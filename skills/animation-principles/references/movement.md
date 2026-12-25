# Timing, physics and acting

## Read the spacing

Timing determines when an event happens. Spacing determines how far the
subject travels between equal time samples. Mark the start, contact,
direction change and rest. Trace a stable point such as the pelvis or center
of a wheel at equal intervals. Widening gaps signal acceleration. A sudden
change in gap or direction needs a cause such as impact, release or braking.

Try a ball dropped from rest. Ignoring drag, after a fraction `u` of its
fall time it has covered `u²` of the drop. At quarter-time intervals the
distances from the starting height are 0%, 6.25%, 25%, 56.25% and 100%.
The widest gap ends at contact. On the way back up, slow toward the apex.
Keep lateral velocity through the apex unless a force changes it.

## Choose the physical response

- **Impact.** Resolve contact at the surface. For an ideal vertical rebound
  from a fixed floor with restitution `e`, reverse the incoming vertical
  velocity and scale its magnitude by `e`. Under constant gravity the new
  peak above contact is `e²` times the previous drop height. With `e = 0.6`
  a 100-unit drop rebounds 36 units, then about 13. Shorten each flight too.
  Stop negligible bounces at rest. Add deformation only if the material warrants it.
- **Weight.** Objects in the same gravity fall at the same rate without drag.
  Show mass through the effort to start or brake, the reaction of the support,
  and how far a load carries its handler. Separate mass from softness.
- **Springs.** Carry displacement and velocity into a changed target. Stiffness
  sets the restoring force and damping resists motion. Increase damping to
  tame ringing. Aim near critical damping for a quick settle from rest without
  overshoot. Check both residual distance and speed before snapping to rest.
- **Playback.** Evaluate authored curves in elapsed time. For a simulated
  system use the engine's time step or a stable fixed step, and handle resume
  after a long pause. Check that the same elapsed time produces comparable
  poses at different refresh rates.

## Block a character action

For a heavy lift, establish the line of action and the support under the
combined load. Place the feet, lower the hips, make the grip, build tension,
then drive upward through the legs. Let the box leave the floor only after
the hands take its weight. Compare with an empty box that leaves immediately.

Keep planted feet fixed relative to the supporting surface and hands fixed
to the prop through the grip. Track the pelvis, knees and wrists between
poses for sliding, flips, impossible reach or intersections. In a moving
shot, inspect both the world-space contacts and the projected silhouette.
Use joint rotations and weight transfer to carry the action. Offset clothing,
hair or a reaction only when the main action still reads.

## Close a loop

For a continuous loop, match the pose and direction of travel across the
join, including secondary parts. Sample at `0` through just before the period
to avoid holding the first pose twice. For a traveling walk, compare relative
poses after accounting for the stride displacement. Check the last few frames
against the first few and watch multiple cycles for drift, a hitch or a foot
that slides during the support phase.
