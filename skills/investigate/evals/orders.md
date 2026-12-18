# Order refresh excerpts

## Web: `src/orders.js` at `ac91de2`

```js
export async function saveOrder(order) {
  await api.save(order)
  await delay(500)
  return api.list()
}
```

## Mobile: `src/orders.js` at `dcaf713`

```js
export async function saveOrder(order) {
  const { jobId } = await api.save(order)
  await waitForStatus(jobId, 'applied')
  return api.list()
}
```

## API: `docs/orders.md` at `cea4420`

Save returns 202 and a job ID when the queue accepts a request. The list reads
from the order projection. The job reports `applied` only after that projection
has been updated. Processing time has no upper bound in this contract.

## History

- Web `bef1234` introduced `delay(500)`. Its linked PR #41 says: "The list can
  lag behind save. Wait briefly until the API exposes completion status."
- API `cea4420` added the job status endpoint. The web client has not adopted it.
- Web `ac91de2` last touched the delay line while formatting the file. The diff
  changes indentation only. None of the records explains the exact duration.
