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
        $this->log('ট্র্যাশ থেকে ফিরিয়েছেন', $records);

        return back()->with(...$this->said($records, 'ফেরানো হয়েছে'));
    }

    public function destroy(Request $request): RedirectResponse
    {
        $records = $this->chosen($request);
        $this->log('একেবারে মুছেছেন', $records);
        $records->each(Trash::wipe(...));

        return back()->with(...$this->said($records, 'একেবারে মোছা হয়েছে'));
    }

    private function chosen(Request $request): Collection
    {
        return Trash::find($request->validate(['names' => 'required|array|max:100', 'names.*' => 'string|max:40'], [], ['names' => 'বাছাই'])['names']);
    }

    private function log(string $did, Collection $records): void
    {
        if ($records->count() === 1) {
            [, $what, $title] = Trash::describe(explode('-', $records->keys()[0])[0], $records->first());
            Activity::log($did, "$what: $title");
        } elseif ($records->isNotEmpty()) {
            Activity::log($did, Local::digits($records->count()).'টা জিনিস');
        }
    }

    private function said(Collection $records, string $done): array
    {
        return $records->isEmpty() ? ['notice', 'এগুলো আর ট্র্যাশে নেই।'] : ['ok', Local::digits($records->count())."টা {$done}।"];
    }
}
