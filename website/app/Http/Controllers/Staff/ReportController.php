<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Album;
use App\Models\AppCrash;
use App\Models\Learn\Batch;
use App\Support\Hosting;
use App\Support\Library;
use App\Support\LinkCheck;
use App\Support\Panel;
use App\Support\Sheet;
use App\Support\Usage;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** What the site tells about itself: who came, what comes when, and whether all is well. */
class ReportController extends Controller
{
    public function visits(Request $request): View|BinaryFileResponse
    {
        $days = in_array((int) $request->query('days'), [1, 7, 30, 90, 365]) ? (int) $request->query('days') : 30;
        $place = in_array($request->query('place'), Usage::PLACES) ? $request->query('place') : null;
        $teachers = $request->query('who') === 'teachers';
        $batch = $request->integer('batch') ?: null;
        $people = in_array($place, ['lms', 'app']) || $request->query('excel') === 'people' ? Usage::people($days, $teachers, $batch) : null;
        $visitors = Usage::days(max($days, 7), $place);
        $daily = Usage::daily($days, $place);
        if ($request->query('excel')) {
            return $this->sheet($request->query('excel') === 'people' ? [
                [__('Name'), ...$teachers ? [] : [__('Roll'), __('Batch')], __('Minutes'), __('Days'), __('Last came')],
                ...$people->map(fn ($p) => [$p->who->called(), ...$teachers ? [] : [$p->who->code, $p->who->batch?->label()], (int) round($p->seconds / 60), $p->days, $p->last?->format('Y-m-d H:i') ?? __('Has not come')]),
            ] : [
                [__('Day'), __('people'), __('Visits'), __('Minutes')],
                ...$visitors->take(-$days)->map(fn ($n, $day) => [$day, $n, (int) ($daily[$day]->visits ?? 0), (int) round(($daily[$day]->seconds ?? 0) / 60)])->values(),
            ], $place ?? 'all');
        }

        return view('staff.visits', [
            'days' => $days, 'place' => $place, 'visitors' => $visitors, 'daily' => $daily, 'change' => Usage::change($days, $place), 'sum' => Usage::sum($days, $place), 'now' => Usage::now($place),
            'pages' => Usage::pages($days, 20, $place), 'devices' => Usage::by('device', $days, $place), 'sources' => Usage::by('source', $days, $place), 'since' => Usage::since(),
            'people' => $people, 'teachers' => $teachers, 'batch' => $batch, 'batches' => $people && ! $teachers ? Batch::whereHas('students', fn ($q) => $q->where('is_active', true))->get() : collect(),
        ]);
    }

    private function sheet(array $rows, string $name): BinaryFileResponse
    {
        [$path, $type] = Sheet::make($rows);

        return response()->download($path, "visitors-$name-".now()->format('Y-m-d').".$type")->deleteFileAfterSend();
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
            'crashes' => AppCrash::latest('updated_at')->limit(30)->get(),
            'links' => $check->last(), 'files' => $files, 'unused' => $files->filter(fn ($f) => ! $f['uses'])->sum('size'),
            'database' => (int) rescue(fn () => array_sum(array_column(Schema::getTables(DB::getDriverName() === 'sqlite' ? null : DB::getDatabaseName()), 'size')), 0, false),
            'room' => Hosting::room(), 'logs' => array_sum(array_map(filesize(...), glob(storage_path('logs/*.log')) ?: [])),
            'updated' => $time(public_path('release.txt')), 'daily' => $time("$home/daily"),
        ]);
    }

    /** It is mended, or not worth keeping. */
    public function forget(AppCrash $crash): RedirectResponse
    {
        $crash->delete();

        return back()->with('ok', __('Taken off the list. If it happens again, it comes back.'));
    }

    public function check(LinkCheck $check): RedirectResponse
    {
        set_time_limit(90);
        $check->run(15);

        return back()->with('ok', __('The links have been checked.'));
    }
}
