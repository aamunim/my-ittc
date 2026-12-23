<?php

use App\Http\Middleware\EnsureLearner;
use App\Http\Middleware\EnsureStaff;
use App\Http\Middleware\EnsureTeacher;
use App\Http\Middleware\OldAddress;
use App\Http\Middleware\PageLanguage;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpKernel\Exception\HttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        // routes/web.php gives the session only to the pages that need one.
        using: fn () => Route::middleware(SubstituteBindings::class)->group(base_path('routes/web.php')),
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend([OldAddress::class, PageLanguage::class]);
        $middleware->encryptCookies(except: [PageLanguage::STAFF]);
        $middleware->append(SecurityHeaders::class);
        $middleware->alias(['staff' => EnsureStaff::class, 'learn' => EnsureLearner::class, 'teacher' => EnsureTeacher::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // A form left open too long: back to it, with what was typed.
        $exceptions->render(function (HttpException $e, $request) {
            if ($e->getPrevious() instanceof TokenMismatchException && ! $request->expectsJson()) {
                return back()->withInput($request->except('password', 'current', 'new', 'code', '_token'))
                    ->withErrors(__('This page was open for too long. Please send it again.'));
            }
        });
    })->create();
