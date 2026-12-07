# Sent by upload-artifact.mjs to the selected host. Not a standalone entry point.
set -eu
export LC_ALL=C
umask 077

action=$1
staging=$2
name=$3
key=$4
expected_digest=$5
size=$6
expected_host=$7
basis=$8
basis_digest=$9
slot=$staging/.server-ops-upload-$key
marker=$slot/.upload-key
partial=$slot/.partial
ready=$slot/$name

fail() {
    printf 'server-ops-upload:%s\n' "$1" >&2
    exit 1
}

exists() { [ -e "$1" ] || [ -L "$1" ]; }
regular() { [ -f "$1" ] && [ ! -L "$1" ]; }
private_dir() {
    [ -d "$1" ] && [ ! -L "$1" ] && [ "$(realpath -e -- "$1")" = "$1" ] \
        && [ "$(stat -c '%u:%a' -- "$1")" = "$uid:700" ]
}
owned_file() { regular "$1" && [ "$(stat -c '%u:%h' -- "$1")" = "$uid:1" ]; }

digest() {
    hash=$(sha256sum < "$1") || return 1
    printf '%s\n' "${hash%% *}"
}

check_capacity() {
    needed=$size
    if exists "$partial"; then
        owned_file "$partial" || fail SLOT_CONFLICT
        # GNU stat reports allocation in 512-byte blocks. This is a minimum,
        # not a reservation or a check for quotas/copy-on-write overhead.
        blocks=$(stat -c %b -- "$partial") || fail DISK_CHECK
        needed=$((size - blocks * 512))
    elif [ -n "$basis" ]; then
        regular "$basis" && [ -r "$basis" ] && [ "$(realpath -e -- "$basis")" = "$basis" ] || fail BASIS_FILE
        basis_size=$(stat -c %s -- "$basis") || fail BASIS_FILE
        [ "$needed" -ge "$basis_size" ] || needed=$basis_size
        [ "$(digest "$basis")" = "$basis_digest" ] || fail BASIS_CHECKSUM
    fi
    disk=$(df -B1 --output=avail -- "$staging") || fail DISK_CHECK
    free=$(printf '%s\n' "$disk" | awk 'NR == 2 && $1 ~ /^[0-9]+$/ { print $1 }')
    [ -n "$free" ] || fail DISK_CHECK
    [ "$free" -ge "$needed" ] || fail NO_SPACE
}

[ "$(hostname)" = "$expected_host" ] || fail HOST_MISMATCH
uid=$(id -u)
if [ "$action" = inspect ]; then
    for program in rsync flock realpath stat sha256sum df awk mkdir cp mv; do
        command -v "$program" >/dev/null 2>&1 || fail REMOTE_TOOLS
    done
    # Some receivers advertise --inplace/--partial without preserving a partial
    # on a broken connection. The runbook supports a GNU rsync receiver only.
    version=$(rsync --inplace --partial --ignore-times --version) || fail REMOTE_TOOLS
    case "$version" in
        rsync\ *version\ *) ;;
        *) fail REMOTE_TOOLS ;;
    esac
fi
private_dir "$staging" || fail STAGING_DIR

created=''
if ! exists "$slot"; then
    case "$action" in
        inspect)
            printf 'absent\n'
            exit 0
            ;;
        prepare)
            check_capacity
            if mkdir -- "$slot"; then
                (set -C; printf '%s\n' "$key" > "$marker") || fail STAGING_WRITE
                created=yes
            elif ! exists "$slot"; then
                fail STAGING_WRITE
            fi
            ;;
        *) fail STAGING_WRITE ;;
    esac
fi

private_dir "$slot" && owned_file "$marker" && IFS= read -r stored_key < "$marker" \
    && [ "$stored_key" = "$key" ] || fail SLOT_CONFLICT
# Hold a lock on the directory, not on a file that a later retry could recreate.
exec 9< "$slot"
flock -n 9 || fail SLOT_BUSY

part_size=''
if exists "$partial"; then
    owned_file "$partial" || fail SLOT_CONFLICT
    part_size=$(stat -c %s -- "$partial") || fail SLOT_CONFLICT
fi
if exists "$ready"; then
    owned_file "$ready" || fail SLOT_CONFLICT
    [ "$(digest "$ready")" = "$expected_digest" ] || fail STAGED_CONFLICT
    if [ -n "$part_size" ]; then printf 'ready %s\n' "$part_size"; else printf 'ready\n'; fi
    exit 0
fi

case "$action" in
    inspect)
        if [ -n "$part_size" ]; then printf 'partial %s\n' "$part_size"; else printf 'empty\n'; fi
        ;;
    prepare)
        [ "$created" = yes ] || check_capacity
        if [ -z "$part_size" ]; then
            (set -C; : > "$partial") || fail STAGING_WRITE
            if [ -n "$basis" ]; then cp -- "$basis" "$partial" || fail STAGING_WRITE; fi
            part_size=$(stat -c %s -- "$partial") || fail STAGING_WRITE
        fi
        printf 'partial %s\n' "$part_size"
        ;;
    finish)
        [ -n "$part_size" ] || fail STAGING_WRITE
        [ "$part_size" = "$size" ] && [ "$(digest "$partial")" = "$expected_digest" ] || fail CHECKSUM_MISMATCH
        mv -nT -- "$partial" "$ready" || fail STAGING_WRITE
        # Older GNU mv -n exits zero even when it did not move the file.
        if exists "$partial"; then fail STAGED_CONFLICT; fi
        printf 'ready\n'
        ;;
    *) fail STAGING_WRITE ;;
esac
