import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Routes accessible without authentication.
 * App UI pages are public so signed-out visitors enter pure in-RAM Demo Mode.
 * All `/api/*` routes and real Server Actions remain strictly protected.
 */
function isPublicRoute(pathname: string): boolean {
  if (pathname.startsWith("/api") || pathname.startsWith("/trpc")) {
    return false;
  }

  return true;
}

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request.nextUrl.pathname)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for Clerk's auto-proxy path
    "/__clerk/:path*",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
