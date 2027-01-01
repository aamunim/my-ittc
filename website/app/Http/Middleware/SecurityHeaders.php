<?php

namespace App\Http\Middleware;

use App\Support\Site;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $headers = $response->headers;
        $private = $request->is('staff', 'staff/*', 'learn', 'learn/*', 'bn/learn', 'bn/learn/*', 'teachers', 'teachers/*', 'bn/teachers', 'bn/teachers/*');
        // Google Analytics: on the public pages, once staff have given its ID.
        $google = ! $private && rescue(fn () => filled(app(Site::class)->get('ga_id')), false, false);
        $headers->set('Content-Security-Policy', implode('; ', [
            "default-src 'self'",
            "img-src 'self' data: blob: https://i.ytimg.com".($google ? ' https://*.google-analytics.com https://*.googletagmanager.com' : ''),
            ...$google ? ["script-src 'self' https://*.googletagmanager.com", "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com"] : [],
            "style-src 'self' 'unsafe-inline'",
            "media-src 'self' blob:",
            // A class's recording may be in its teacher's Google Drive.
            'frame-src https://www.youtube-nocookie.com'.($request->is('learn/recordings/*', 'bn/learn/recordings/*') ? ' https://drive.google.com' : ''),
            "frame-ancestors 'none'",
            "form-action 'self'",
            "base-uri 'none'",
            "object-src 'none'",
        ]));
        $headers->set('X-Content-Type-Options', 'nosniff');
        // Browsers then never try this address without https. Not for the domain's other names.
        if ($request->isSecure() && app()->isProduction()) {
            $headers->set('Strict-Transport-Security', 'max-age=31536000');
        }
        headers_sent() || header_remove('X-Powered-By');
        $headers->set('X-Frame-Options', 'DENY');
        $headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        // Teachers speak their comments; nothing else on the site needs the microphone.
        $headers->set('Permissions-Policy', 'camera=(), microphone=('.($request->is('learn/*', 'bn/learn/*') ? 'self' : '').'), geolocation=()');
        if ($private) {
            $headers->set('Cache-Control', 'no-store, private');
        }
        if ($private || ! config('site.indexable')) {
            $headers->set('X-Robots-Tag', 'noindex, nofollow');
        }

        return $response;
    }
}
