<?php

namespace App\Providers;

use App\Support\LearnJson;
use App\Support\Site;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(Site::class);
    }

    public function boot(): void
    {
        // Links and redirects always use the site's own address, whatever Host a request names.
        if ($this->app->isProduction()) {
            URL::forceRootUrl(config('app.url'));
            URL::forceScheme(parse_url(config('app.url'), PHP_URL_SCHEME));
        }
        // By the person, not by the address: a whole class may be on the college's Wi-Fi.
        $who = fn (Request $r) => $r->route()->getName().'|'.implode('|', Arr::only((array) ($r->hasSession() ? $r->session()->get('learn') : null), ['role', 'id']) ?: [$r->ip()]);
        RateLimiter::for('learn', fn (Request $r) => Limit::perMinutes(10, 30)->by($who($r)));
        RateLimiter::for('learn-quiz', fn (Request $r) => Limit::perMinute(120)->by($who($r)));
        // A whole class may be behind one address.
        RateLimiter::for('count', fn (Request $r) => Limit::perMinute(1500)->by('count|'.$r->ip()));
        RateLimiter::for('crash', fn (Request $r) => Limit::perMinute(20)->by('crash|'.$r->ip()));
        RateLimiter::for('learn-app', fn (Request $r) => [Limit::perMinute(1200)->by('ip|'.$r->ip()), Limit::perMinute(60)->by('one|'.sha1($r->bearerToken() ?? $r->ip()))]);
        // The app draws the LMS's pages itself: it gets what a page shows, not the page.
        View::creator(['learn.*', 'teachers.*'], fn ($view) => LearnJson::instead($view));
        View::composer('*', fn ($view) => $view->with('site', app(Site::class)));
    }
}
