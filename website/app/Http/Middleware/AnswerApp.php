<?php

namespace App\Http\Middleware;

use App\Support\LearnJson;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The LMS's forms lead to a page. The app is told which one, and what to say. */
class AnswerApp
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        return $request->expectsJson() && $response instanceof RedirectResponse ? LearnJson::done($request, $response) : $response;
    }
}
