# Rules

Every local check, where it comes from, and the line it implements. The id in each heading is
the `rule` on an `Issue` and the `[tag]` in the demo output. **osapiens** marks the osapiens
Supplier Portal docs. **EU** marks the EU TRACES EUDR information system docs. Links use text
fragments (`#:~:text=`), which jump to the quoted line in Chromium browsers. Elsewhere they just
open the page.

Checks run in this order: plot fields, feature count, geometry type and coordinates, then 6-decimal
truncation, then ring and area checks on the truncated geometry. A plot or batch that fails any
check is held back and not sent.

## Plots (`POST api_v1_eudrsupplier_plot`)

### `plot-id` (osapiens)
`supplierPlotId` must be a non-empty string.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=For%20supplierPlotId%20the%20message%20is), Data Types and Limits: "A number is rejected. For `supplierPlotId` the message is "Supplier plot id is missing""

### `plot-id-unique` (osapiens)
A `supplierPlotId` may appear only once per request. Every copy of a duplicate is held back, because the client can't tell which copy is right.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=only%20once%20per%20request), errorCode table: "supplierPlotId must be unique: &lt;id&gt;" (HTTP 400 for the whole request), "Send each `supplierPlotId` only once per request"

### `commodity` (osapiens)
`eudrCommodityCode` must be exactly one of `cattle`, `cocoa`, `coffee`, `palmoil`, `rubber`, `soya`, `wood`.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=exactly%20one%20commodity%20type%20must%20be%20specified), Key Fields: "exactly one commodity type must be specified."

### `wood-names` (osapiens)
Wood plots need a non-empty `scientificProductNames`. The client doesn't check that the names are valid EN 13556 codes.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=only%20required%20for%20wood%20products), Key Fields: "Scientific names of wood species (only required for wood products)."

### `one-feature` (osapiens)
`geoJson` must be a FeatureCollection with exactly one feature.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=must%20contain%20exactly%20one%20feature), Rules for plots: "`geoJson` must contain exactly one feature."

### `geometry-type` (osapiens)
The geometry must be Point, Polygon or MultiPolygon.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=supports%20Point%2C%20Polygon%20and%20MultiPolygon%20geometries), Key Fields: "supports Point, Polygon and MultiPolygon geometries; MultiLines and MultiPoints are not supported"

### `coordinates` (EU)
Every position must be a pair of finite numbers, longitude first, within ±180 / ±90. Only the range can be checked; swapped values that stay in range pass.
[EUDR GeoJSON file description](https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html#:~:text=must%20follow%20longitude%2C%20latitude), Definitions: "The order of elements must follow longitude, latitude for coordinates in the EPSG:4326". Common GeoJSON file errors, item 11: "Invalid coordinate range (outside the value ranges 90/-90 or 180/-180)."

### `truncate-6dp` (EU)
Coordinates are cut to 6 decimals, not rounded, before the ring and area checks and before sending. The checks then see the geometry the EU system will store. The cut works on the decimal string to avoid float drift (`1.000001` stays `1.000001`).
[EUDR validation rules](https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/validation-rules.html#:~:text=truncate%20the%20value%20to%206%20decimals), row "Geolocation invalid coordinates": "if there are more than 6 decimals for the coordinates, the system truncate the value to 6 decimals"
[EUDR GeoJSON file description](https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html#:~:text=truncate%20coordinate%20points%20to%206%20decimal%20places), Important notes, item 1: "The information system will truncate coordinate points to 6 decimal places before storing."

### `closed-ring` (osapiens)
Every ring of a Polygon or MultiPolygon needs at least 4 positions, and the first and last must be identical.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=A%20polygon%20must%20be%20closed), Rules for plots: "A polygon must be closed: the first and the last coordinate are identical."
The EU docs say the same: [GeoJSON file description](https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html#:~:text=All%20polygons%20must%20represent%20closed%20shapes), "All polygons must represent closed shapes (i.e. the 1st coordinate pair same as the last)". The 4-position minimum is from the same page: "Polygon geometry types consist of at least four pairs of coordinates".

### `min-area` (osapiens)
Each polygon must be at least 0.01 ha. Area is geodesic and computed with `@turf/area`. Points have no area and are not checked.
[Small plots guide](https://docs.osapiens.com/supplier-portal/docs/anleitung-f%C3%BCr-kleine-grundst%C3%BCcke#:~:text=unter%200%2C01%20ha): it covers "Grundstücken unter 0,01 ha (100 m²)", which cannot be uploaded as polygons.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=The%20minimum%20is%200.01%20hectares), Rules for plots: "Plots below the minimum area are rejected. The minimum is 0.01 hectares (100 square metres)."

### `max-area` (osapiens)
Each polygon may be at most 20,000 ha, or 12,000 ha in BR, CD, ID, NG and VN. When `countryCode` is missing, the API detects the country itself, so the client applies the 12,000 ha limit.
[Plots above the maximum area](https://docs.osapiens.com/supplier-portal/docs/grundst%C3%BCcke-%C3%BCber-dem-maximalen-fl%C3%A4chenlimit-hochladen#:~:text=Die%20maximale%20Fl%C3%A4che%20eines%20Polygons): "Die maximale Fläche eines Polygons beträgt 20.000 ha. In Brasilien, der Demokratischen Republik Kongo, Indonesien, Nigeria und Vietnam gilt weiterhin ein Limit von 12.000 ha." (The page names the countries; the ISO codes are mine.)

For a MultiPolygon, `min-area` and `max-area` apply to each polygon on its own. That is my reading of
[Management of EUDR land plot data](https://docs.osapiens.com/supplier-portal/docs/en/management-of-eudr-land-plot-data#:~:text=Multipolygons%20are%20automatically%20split):
"Multipolygons are automatically split into individual polygons with sequential plot IDs". The developer guide doesn't say.

## Batches (`POST api_v1_eudrsupplier_batch`)

### `batches-per-request` (osapiens)
`upsertBatches` sends at most 10 batches per request. Longer lists go out as several requests (23 batches become 10 + 10 + 3).
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=more%20than%2010%20batches%20in%20one%20request), Data Types and Limits table row "Batches per request | 1 to 10". The HTTP 400 row lists "more than 10 batches in one request".

### `batch-id` (osapiens)
`supplierBatchId` must be a non-empty string.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=supplierBatchId%20is%20required), errorCode 201: "supplierBatchId is required."

### `batch-content` (osapiens)
`plotAssignment` or `ddsList` must be set and not empty.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=plotAssignment%20or%20ddsList%20need%20to%20be%20specified), errorCode 201: "plotAssignment or ddsList need to be specified."

### `dds-format` (osapiens)
`euDdsId` must have 14 characters and `euDdsVerificationCode` 8.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=referenceNumber%20must%20have%2014%20digits), errorCode 201: "referenceNumber must have 14 digits", "verificationNumber must have 8 digits"

### `batch-references` (osapiens)
A batch may have at most 10 references. A batch with more is held back, not split. Splitting would mean several upserts of the same `supplierBatchId`, and the guide doesn't say whether references from separate upserts are merged.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=A%20batch%20can%20have%20up%20to%2010%20references), References: "A batch can have up to 10 references." errorCode 7000: "Maximum number of references exceeded. Limit is 10."

### `document-type` (osapiens)
References must use `documentType: 99`.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=document%20type%20is%20allowed%20for%20supplier%20API), errorCode 103: "Only OTHER_EXTERNAL_REFERENCE (99) document type is allowed for supplier API"

### `plots-per-batch` (osapiens)
A batch must assign fewer than 10,000 plots. The page also says "maximal 10.000" in one place, so the client uses the stricter reading.
[Batches with more than 10,000 plots](https://docs.osapiens.com/supplier-portal/docs/verwaltung-von-chargen-mit-mehr-als-10000-grundst%C3%BCcken#:~:text=weniger%20als%2010.000%20Grundst%C3%BCcke): "Jeder Charge muss weniger als 10.000 Grundstücke enthalten."

## Responses

**Per-item errors.** Every item is checked for `statusCode`, and errorCode 103, 104, 201 or 7000 inside an HTTP 200 response becomes an `{ ok: false, errorCode, meaning }` result. HTTP 401 (errorCode 102) throws `SupplierApiError`. An errorCode the guide doesn't document throws `SupplierApiError` rather than being guessed at.
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=Do%20not%20rely%20on%20the%20HTTP%20status%20alone), Error Handling: "Do not rely on the HTTP status alone. A call with HTTP 200 can still be rejected."

**Paging.** `infoRequests()` requests `?page=1`, `2`, ... and stops after the first response with `hasMore: false`. As a guard, it throws after `maxPages` (default 1000).
[Developer guide](https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide#:~:text=keep%20polling%20until), Step 2: "keep polling until `"hasMore"`: false to receive all requests". The `page` parameter: "Page number to retrieve (default: 1, page size: 50)".

## Where osapiens and the EU differ

- **Minimum area.** osapiens rejects polygons under 0.01 ha. The EU validation rules only state 0.0001 ha, and that is for the area declared for a point. Row "Geolocation area for point": ["When provided, the area must also be higher or equal to 0.0001ha."](https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/validation-rules.html#:~:text=higher%20or%20equal%20to%200.0001ha) I found no EU minimum for polygons. The client uses the osapiens limit, so a 0.005 ha polygon that TRACES would take is held back.
- **Geometry types.** The EU GeoJSON description also defines MultiPoint and GeometryCollection. The osapiens guide says MultiPoints are not supported. The client follows osapiens.
- **Precision.** Only the EU docs mention it (6 decimals, truncated). The client applies it because the data ends up in TRACES.

## Not checked

Polygons with holes and self-intersecting shapes (the EU docs say neither is supported), overlaps
between plots, the 4 ha limit for points (the API payload has no area for a point), EN 13556 code
validity, the EU 25 MB file size limit, and the number of plots per `_plot` request (the guide gives no limit).
