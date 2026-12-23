<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $headers = $response->headers;
        $headers->set('Content-Security-Policy', implode('; ', [
            "default-src 'self'",
            "img-src 'self' data: blob: https://i.ytimg.com",
            "style-src 'self' 'unsafe-inline'",
            "media-src 'self' blob:",
            'frame-src https://www.youtube-nocookie.com',
            "frame-ancestors 'none'",
            "form-action 'self'",
            "base-uri 'none'",
            "object-src 'none'",
        ]));
        $headers->set('X-Content-Type-Options', 'nosniff');
        $headers->set('X-Frame-Options', 'DENY');
        $headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $private = $request->is('staff', 'staff/*', 'learn', 'learn/*', 'bn/learn', 'bn/learn/*', 'teachers', 'teachers/*', 'bn/teachers', 'bn/teachers/*');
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
