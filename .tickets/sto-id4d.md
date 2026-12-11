---
id: sto-id4d
status: closed
deps: []
links: []
created: 2026-12-11T13:33:10Z
type: bug
priority: 0
assignee: Shane Keulen
---
# Storm on storm.sthloc.vip sits behind Pocket ID, and only Traefik reaches 4310 on the LAN

storm.service ran STORM_OWNER_ALWAYS=true listening on 0.0.0.0 and the Traefik route had no Pocket ID, so any LAN or tailnet device was Shane with no token. Fix: tinyauth on the route plus a header carrying Shane's token, ufw admits 4310 only from ubuntu-docker, owner-always off in storm.service.

