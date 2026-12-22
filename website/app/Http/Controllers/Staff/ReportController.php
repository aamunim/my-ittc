<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Album;
use App\Support\Library;
use App\Support\LinkCheck;
use App\Support\Panel;
use App\Support\Visits;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\View\View;

/** What the site tells about itself: who came, what comes when, and whether all is well. */
class ReportController extends Controller
{
    public function visits(Request $request): View
    {
        $days = in_array((int) $request->query('days'), [7, 30, 90]) ? (int) $request->query('days') : 30;

        return view('staff.visits', ['days' => $days, 'visitors' => Visits::days($days), 'change' => Visits::change($days), 'pages' => Visits::pages($days, 20)]);
    }

    /** A month, Sunday first: on each day what comes on the site and what leaves it. */
    public function calendar(Request $request): View
    {
        $asked = (string) $request->query('month');
        $month = CarbonImmutable::today()->startOfMonth();
        if (preg_match('/^(20\d\d)-(0[1-9]|1[0-2])$/', $asked)) {
            $month = CarbonImmutable::createFromFormat('!Y-m-d', "$asked-01", config('app.timezone'));
        }
        $start = $month->startOfWeek(CarbonImmutable::SUNDAY);
        $end = $month->endOfMonth()->endOfWeek(CarbonImmutable::SATURDAY);

        $on = [];
        foreach (Panel::kinds() as $kind) {
            $spec = Panel::spec($kind);
            $dates = array_intersect($kind === 'album' ? [] : ['published_on', 'ends_on'], $spec['fields']);
            foreach ($dates as $date) {
                foreach (Panel::query($kind)->whereBetween($date, [$start->toDateString(), $end->endOfDay()->toDateTimeString()])->orderBy('id')->get() as $r) {
                    $on[$r->$date->toDateString()][] = [
                        'title' => $r->t($spec['title']), 'what' => $spec['one'], 'url' => route('staff.records.edit', [$kind, $r->id]),
                        'ends' => $date === 'ends_on', 'off' => ! $r->is_published,
                    ];
                }
            }
        }
        foreach (Album::whereBetween('held_on', [$start->toDateString(), $end->endOfDay()->toDateTimeString()])->get() as $album) {
            $on[$album->held_on->toDateString()][] = ['title' => $album->t('title'), 'what' => __('Album, day of the event'), 'url' => route('staff.records.edit', ['album', $album->id]), 'ends' => false, 'off' => ! $album->is_published];
        }

        return view('staff.calendar', ['month' => $month, 'days' => collect($start->daysUntil($end))->map(fn ($d) => $d->startOfDay()), 'on' => $on]);
    }

    public function health(LinkCheck $check): View
    {
        $files = Library::all();
        $home = dirname((string) realpath(storage_path()));
        $time = fn (string $file) => is_file($file) ? CarbonImmutable::createFromTimestamp(filemtime($file), config('app.timezone')) : null;

        return view('staff.health', [
            'links' => $check->last(), 'files' => $files, 'unused' => $files->filter(fn ($f) => ! $f['uses'])->sum('size'),
            'database' => (int) rescue(fn () => array_sum(array_column(Schema::getTables(DB::getDriverName() === 'sqlite' ? null : DB::getDatabaseName()), 'size')), 0, false),
            'logs' => array_sum(array_map(filesize(...), glob(storage_path('logs/*.log')) ?: [])),
            'updated' => $time(public_path('release.txt')), 'daily' => $time("$home/daily"),
        ]);
    }

    public function check(LinkCheck $check): RedirectResponse
    {
        set_time_limit(90);
        $check->run(15);

        return back()->with('ok', __('The links have been checked.'));
    }
}
