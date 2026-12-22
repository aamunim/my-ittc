<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Support\Local;
use App\Support\Trash;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\View\View;

class TrashController extends Controller
{
    private const PER_PAGE = 40;

    public function index(Request $request): View
    {
        $all = Trash::all();
        $page = max(1, min((int) $request->query('page', 1), (int) ceil($all->count() / self::PER_PAGE)));
        $names = $all->forPage($page, self::PER_PAGE)->map(fn ($row) => "{$row['kind']}-{$row['id']}");
        $records = Trash::find($names->all());

        return view('staff.trash', [
            'records' => $names->filter(fn ($name) => $records->has($name))->mapWithKeys(fn ($name) => [$name => $records[$name]]),
            'pages' => new LengthAwarePaginator([], $all->count(), self::PER_PAGE, $page, ['path' => $request->url()]),
        ]);
    }

    public function restore(Request $request): RedirectResponse
    {
        $records = $this->chosen($request);
        $records->each->restore();
        $this->log('brought back from trash', $records);

        return back()->with(...$this->said($records, __('Brought back')));
    }

    public function destroy(Request $request): RedirectResponse
    {
        $records = $this->chosen($request);
        $this->log('deleted for good', $records);
        $records->each(Trash::wipe(...));

        return back()->with(...$this->said($records, __('Deleted for good')));
    }

    private function chosen(Request $request): Collection
    {
        return Trash::find($request->validate(['names' => 'required|array|max:100', 'names.*' => 'string|max:40'], [], ['names' => __('Select')])['names']);
    }

    private function log(string $did, Collection $records): void
    {
        if ($records->count() === 1) {
            [, $what, $title] = Trash::describe(explode('-', $records->keys()[0])[0], $records->first());
            Activity::log($did, "$what: $title");
        } elseif ($records->isNotEmpty()) {
            Activity::log($did, trans_choice(':records thing|:records things', $records->count(), ['records' => Local::digits($records->count())]));
        }
    }

    private function said(Collection $records, string $done): array
    {
        return $records->isEmpty() ? ['notice', __('These are no longer in the trash.')] : ['ok', __(':done: :records.', ['records' => Local::digits($records->count()), 'done' => $done])];
    }
}
