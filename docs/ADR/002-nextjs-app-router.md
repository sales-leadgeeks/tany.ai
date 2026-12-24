# ADR-002: Next.js App Router for Frontend

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The frontend needs Server-Side Rendering (SSR) for the public-facing homepage (SEO, knowledge base preloading) while providing a rich client-side experience for the admin panel.

## Decision

Use Next.js 16 with App Router, React 19, and Tailwind CSS v4. Leverage Server Components for public pages and Server Actions for admin form handling.

## Consequences

- **Positive:** Server Components deliver fast initial loads with SEO benefits. Server Actions simplify form handling with built-in revalidation. App Router provides clean routing with layouts.
- **Negative:** Authentication flow complexity increases with the need for BFF proxy routes. Mental model split between server and client components requires discipline.

## Alternatives Considered

- **React SPA with Vite:** Poor SEO for public portfolio pages.
- **Remix:** Different data loading paradigm; Next.js has broader community adoption.
- **SvelteKit:** Smaller ecosystem for the component libraries used here.
