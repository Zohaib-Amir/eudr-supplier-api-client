# eudr-supplier-api-client

A TypeScript client for the EUDR Supplier API, written from the public osapiens
[developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide).
It has typed models for the four endpoints (`_plot`, `_batch`, `_inforequest_list`, `_inforequest`)
and:

- pre-checks plots: one feature, Point/Polygon/MultiPolygon, closed rings, 0.01 ha
  minimum, [20,000 ha maximum (12,000 ha in BR/CD/ID/NG/VN)](https://docs.osapiens.com/supplier-portal/docs/grundst%C3%BCcke-%C3%BCber-dem-maximalen-fl%C3%A4chenlimit-hochladen)
- [checks each MultiPolygon part on its own](https://docs.osapiens.com/supplier-portal/docs/en/management-of-eudr-land-plot-data)
- truncates coordinates to 6 decimals, like the EU system
- sends at most 10 batches per request, holding back batches over 10 references or
  [with 10,000 or more plots](https://docs.osapiens.com/supplier-portal/docs/verwaltung-von-chargen-mit-mehr-als-10000-grundst%C3%BCcken)
- pages `_inforequest_list` until `hasMore` is false
- returns per-item errors (103/104/201/7000) inside HTTP 200 responses as typed failures; HTTP 401
  (errorCode 102) throws `SupplierApiError`

[RULES.md](RULES.md) links each check to the doc line it implements; the local
[mock](mock/README.md) is built from the same docs.

## Run (Node 22.12+)

```sh
npm install
npm test
npm run demo
```

The demo sends `fixtures/simulated-plots.json` (simulated data) to the mock and prints the plots
sent, those held back and why, the batch requests of at most 10, and an item error 104 inside an
HTTP 200.

## osapiens vs EU

The client rejects polygons under 0.01 ha, as osapiens does. The EU rules give 0.0001 ha, only for
a point's stated area.

## Rough edges

- It has never been run against the real API, which needs credentials. Tests use the mock, not
  recorded responses from the real API. The docs may lag the live API.
- Types are hand-written from the public guide. It names a separate, login-protected EUDR Technical
  API documentation as the leading source for payloads; suppliers get the login from their osapiens
  HUB customer. I found no public OpenAPI spec.
- The guide sets no plots-per-request limit; all plots go in one request.

For real use, read the credentials from environment variables.
