# Mock Supplier API

`mock/server.ts` is a local mock written from the public
[Supplier API developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide).
It is **not** the osapiens service and has never been compared with it. It exists so the tests
and `npm run demo` run without credentials.

## What it implements (all from the guide)

- The four paths `/api_v1_eudrsupplier_plot`, `_batch`, `_inforequest_list` and `_inforequest`.
  Any other path gets HTTP 401, which the guide lists for a wrong path.
- A missing `Authorization: Basic ...` or `x-osapiens-account-id` header gets HTTP 401 with
  errorCode 102 "Unauthorized".
- `_plot`: HTTP 400 "Invalid request data" for an empty array or a non-array, and HTTP 400
  "supplierPlotId must be unique: <id>" for duplicate IDs. Otherwise HTTP 200 with one item per
  plot. Errors are 103 for a missing ID, missing geoJson, bad commodity, a feature count other
  than 1, an open polygon, or an area under 100 m².
- `_batch`: HTTP 400 for an empty array or more than 10 batches. Otherwise HTTP 200 with one item
  per batch. Errors are 201 for the ID, plotAssignment/ddsList, validTillDate and DDS lengths,
  7000 for more than 10 references, 103 for a documentType other than 99, and 104 for a plot
  that was never created.
- `_inforequest_list?page=N`: 50 records per page with `currentPage` and `hasMore`.
- `_inforequest`: HTTP 500 with an empty body when `informationRequestKey` is missing.
  Otherwise one result object, with item errors 201, 103 and 7000 using the messages in the
  guide's tables.

## Where it fills gaps

- The guide prints the area error as "AreaValidation failed: ... is smaller than the minimum
  threshold ...". The mock returns that text with the `...` left in.
- A 400 body is plain text. The guide only gives the message, not the body format.
- An unknown `informationRequestKey` returns 201 "Information request invalid". The guide uses
  that message for a key that belongs to another request.
- `_inforequest` reports only the first failing item.
- It does not check maximum plot area, geometry types or wood species names, because the guide
  documents no API error for them. Those checks exist only in the client.
- It does not change a request's status after a response, and does not model the window in
  which an answered request leaves the list.
- The information requests (`SAMPLE-IR-0001`, ...) are generated sample data shaped like the
  guide's purchase-order example. Real keys are opaque strings.
- Everything is held in memory and reset on each start.
