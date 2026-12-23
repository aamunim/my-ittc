<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Once the site is at the domain's root, what led to it before still does: its folder (/ittc-web/…), and
 * the old website's pages. Before that it does nothing.
 */
class OldAddress
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! config('site.indexable')) {
            return $next($request);
        }
        $home = rtrim((string) config('app.url'), '/');
        $folder = $request->getBaseUrl();
        $looks = $request->isMethod('GET') || $request->isMethod('HEAD');
        if ($folder !== '' && str_starts_with($request->getRequestUri(), $folder)) {
            // The installed app knows only this address, and takes links, files and sign-in from no other.
            $app = $request->expectsJson() || str_contains((string) $request->userAgent(), 'MyIttcApp/');
            if ($looks && ! $app) {
                return $this->to($home.substr($request->getRequestUri(), strlen($folder)));
            }
            url()->forceRootUrl($home.$folder);
            config(['app.url' => $home.$folder, 'filesystems.disks.public.url' => "$home$folder/storage", 'session.path' => $folder]);

            return $next($request);
        }

        $response = $next($request);
        if ($looks && $response->getStatusCode() === 404 && ($page = $this->page(trim($request->decodedPath(), '/'))) !== null) {
            return $this->to("$home/$page");
        }

        return $response;
    }

    /** The page here that has what the old website's had. */
    private function page(string $path): ?string
    {
        $path = mb_strtolower($path);
        foreach (config('old-site') as $page => $olds) {
            foreach ($olds as $old) {
                if (fnmatch($old, $path)) {
                    return $page;
                }
            }
        }

        return null;
    }

    /** For good, but a browser asks again after an hour, in case the site has to go back. */
    private function to(string $address): RedirectResponse
    {
        return new RedirectResponse($address, 301, ['Cache-Control' => 'public, max-age=3600']);
    }
}
