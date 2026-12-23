import type { RouteMeta } from "@analogjs/router";
import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";

export const routeMeta: RouteMeta = {
  title: "Page not found · Agentyx",
  meta: [{ name: "robots", content: "noindex" }],
};

/** Prerendered as the top-level 404.html, which the host serves with a real 404 status. */
@Component({
  selector: "app-not-found-page",
  imports: [RouterLink],
  template: `
    <main class="overflow-x-hidden bg-background">
      <div class="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-28">
        <h1 class="display-2 max-w-3xl">There is no page here.</h1>
        <p class="lede mt-5 max-w-2xl text-muted-foreground">
          The address may be old or mistyped. These are the places people usually want:
        </p>
        <ul class="mt-8 grid max-w-2xl gap-px border-t border-wire">
          @for (link of links; track link.path) {
            <li class="border-b border-wire">
              <a
                class="block py-4 text-foreground underline-offset-4 hover:underline"
                [routerLink]="link.path"
              >
                {{ link.label }}
              </a>
            </li>
          }
        </ul>
      </div>
    </main>
  `,
})
export default class NotFoundPageComponent {
  readonly links = [
    { path: "/packs", label: "Packs and the Skills they carry" },
    { path: "/docs/getting-started", label: "Getting started" },
    { path: "/docs/reference/cli", label: "CLI reference" },
    { path: "/", label: "Home" },
  ];
}
