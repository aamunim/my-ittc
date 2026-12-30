<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\InputBag;
use Symfony\Component\HttpFoundation\Response;

/** No address and no form of a guest takes a list. One that has "q[]=x" in the place of "q=x" is read as if it was left out. */
class PlainInput
{
    public function handle(Request $request, Closure $next): Response
    {
        $this->clean($request->query);
        if ($request->is('contact', 'bn/contact', '*login', '*login/*')) {
            $this->clean($request->request);
        }

        return $next($request);
    }

    private function clean(InputBag $given): void
    {
        $given->replace(array_filter($given->all(), fn ($value) => ! is_array($value)));
    }
}
