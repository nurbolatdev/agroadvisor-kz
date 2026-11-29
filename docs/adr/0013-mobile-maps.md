# ADR 0013: Mobile maps: MapLibre, OpenFreeMap, external navigators

- Status: proposed, needs the lead's approval (new libraries and an external tile service)
- Applies to: `apps/mobile` (M17, shop map; M12, field point map; M18, disease map)

## Context

The farmer opens a map of agro shops near them, sees the nearest one and gets a route. The product is free for
now, so the map must not need a paid key. The phone has to know where the farmer is, but only while the screen is
in use. Routing is not a goal of the app: navigators do it better.

## Decision

- **Map: `@maplibre/maplibre-react-native` 11.5.1** with its Expo config plugin (no keys in the config). Only
  the map components `features/*/*Map.tsx` (`ShopMap`, `FieldPointMap`) import it, so a change of the API or the
  library touches these files; screens and their tests use them as components. What the maps share (the style
  address, the conversion of coordinates) lives in `src/lib/map.ts`.
- **Tiles: OpenFreeMap, style `liberty`** (`tiles.openfreemap.org`): free, no key. The attribution to
  OpenFreeMap and OpenStreetMap stays visible on the map (ODbL). The map will not look like the pictures of the
  design: they are an illustration.
- **Farmer's point: `expo-location`**, permission "when in use" only, background location is off. The last known
  position (up to 10 minutes old) first, then the current one with a 10 second timeout. On refusal, an error or
  disabled services the point is the centre of the region from the profile; with neither, the screen asks for
  the location. The text of the permission is in ru, kk and en. Location code is shared in `src/lib/location`.
- **Field point (M12):** the farmer sets the point of a field by touching the map or by pressing "use my
  location". Nothing is requested when the form opens, so the permission prompt follows a clear action. The
  coordinates are rounded to 6 decimal places before they are sent (an API limit).
- **Route: external navigators only** (2GIS, Yandex Maps, Google Maps). A deep link first, a web link when the
  deep link fails, both through `Linking.openURL`. `canOpenURL` is not used, so the native config needs no
  `LSApplicationQueriesSchemes` or `<queries>`. The chosen navigator is remembered on the phone only after it
  opened successfully.
- **Disease map (M18):** `DiseaseMap.tsx` draws a `GeoJSONSource` with a `circle` layer at the centre of each
  region, until the boundaries asset (B17b) exists. The labels are `Marker` views, not a symbol layer, so the
  font and accessibility follow the app. The status of this ADR does not change.
- **Shops are loaded from the backend** (`/api/shops/nearby`, ADR 0011); the phone sends the point of the farmer
  and a radius, nothing else. A phone number is shown as text, with no call button.

## Consequences

- OpenFreeMap has no SLA. If it is down the map has no tiles, while markers, the list and routes still work.
  A paid or self-hosted tile source is a change of the style address.
- MapLibre is a native module: the development build must be rebuilt on iOS and Android, and the map is checked
  on devices, not only by tests.
- The deep link formats of the navigators are checked on devices with and without the apps installed.
- The brand colors of 2GIS and Yandex are tokens outside the palette of the design system.
- The map and the card cannot show stock or opening hours as a state: the API has neither.

## Rejected

- **`react-native-maps`:** a Google key on Android, a different look on each platform.
- **Paid tiles (Mapbox, Google, MapTiler):** a key to keep secret and a bill for a free product.
- **A static picture of the map:** no markers to touch, no movement.
- **Built-in routing:** a routing service in the stack and a lot of code for what the navigators already do.
- **A shared wrapper over MapLibre:** it would hide a small API behind one more layer and still need the
  per-screen differences (markers against a single point).
- **A fixed pin in the centre of the map:** the point would depend on panning, which clashes with the scroll of
  the form; an explicit touch or button is clearer.
- **`canOpenURL` checks:** they need native config entries for every navigator and still do not tell whether the
  link will work.
