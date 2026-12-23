---
name: angular-architecture
description: Angular feature boundaries, DI, change detection and accessibility. Use when adding or restructuring Angular features, services or routes.
---

# Angular architecture

- **Organize by feature:** components, services, routes and tests together. Lazy-load each feature
  with `loadComponent` or `loadChildren`.
- **State lives with its owner.** Keep local state in the component. Share it through a service
  provided at the narrowest level: component, route `providers`, then root. A root service lives as
  long as the app.
- **Components** render and translate events; services hold data access and rules. Split container
  from presentation only when it clarifies ownership or testing.
- **Direction:** features do not import each other's internals. Move shared code down, not sideways.
- **Change detection:** write for `OnPush` and zoneless. Update through signals, inputs, template
  events or the async pipe. Mutating an object in place or setting a field in a timer does not
  schedule a render.
- **Cross-cutting behavior:** functional guards, resolvers and interceptors. A guard improves
  navigation; it is not authorization.
- **Accessibility:** after a route change, set the title and move focus to the new content.

Check with a production build: the feature lands in its own chunk and no shared code imports it.
