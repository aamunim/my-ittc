<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Support\Library;
use App\Support\Local;
use App\Support\Media;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\View\View;

/** The library of files. A form asks for the same list, without the page around it, to choose from. */
class FileController extends Controller
{
    private const PER_PAGE = 24;

    public function index(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $shows = ['' => __('All'), 'image' => __('Pictures'), 'pdf' => 'PDF', 'unused' => __('Not used')];
        $show = isset($shows[(string) $request->string('show')]) ? (string) $request->string('show') : '';
        $all = Library::all();
        $spellings = Panel::spellings($words);
        $files = $all->filter(fn ($f) => match ($show) {
            'unused' => ! $f['uses'],
            '' => true,
            default => $f['type'] === $show,
        })->when($words !== '', fn ($files) => $files->filter(fn ($f) => collect([$f['name'], ...array_column($f['uses'], 0)])
            ->contains(fn ($text) => collect($spellings)->contains(fn ($word) => mb_stripos((string) $text, $word) !== false))));
        $page = max(1, min((int) $request->query('page', 1), (int) ceil($files->count() / self::PER_PAGE)));

        return view($request->ajax() ? 'staff.files.choose' : 'staff.files.index', [
            'files' => (new LengthAwarePaginator($files->forPage($page, self::PER_PAGE)->values(), $files->count(), self::PER_PAGE, $page, ['path' => $request->url()]))->withQueryString(),
            'shows' => $shows, 'show' => $show, 'words' => $words, 'count' => $all->count(), 'size' => $all->sum('size'),
            'unused' => $all->whereIn('uses', [[]])->sum('size'),
        ]);
    }

    /** Deletes for good those that are used nowhere. */
    public function destroy(Request $request): RedirectResponse
    {
        $paths = $request->validate(['paths' => 'required|array|max:100', 'paths.*' => 'string|max:60'], [], ['paths' => __('Select')])['paths'];
        $gone = count(array_filter($paths, Media::delete(...)));
        if ($gone) {
            Activity::log('deleted for good', trans_choice(':gone unused file|:gone unused files', $gone, ['gone' => Local::digits($gone)]));
        }
        $kept = count($paths) - $gone;

        return back()->with($gone ? 'ok' : 'notice', trim(($gone ? trans_choice(':gone file deleted for good.|:gone files deleted for good.', $gone, ['gone' => Local::digits($gone)]).' ' : '').($kept ? __(':kept not deleted: in use somewhere, or already deleted.', ['kept' => Local::digits($kept)]) : '')));
    }
}
