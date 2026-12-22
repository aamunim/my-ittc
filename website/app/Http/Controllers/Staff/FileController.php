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
        $shows = ['' => 'সব', 'image' => 'ছবি', 'pdf' => 'PDF', 'unused' => 'অব্যবহৃত'];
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
        $paths = $request->validate(['paths' => 'required|array|max:100', 'paths.*' => 'string|max:60'], [], ['paths' => 'বাছাই'])['paths'];
        $gone = count(array_filter($paths, Media::delete(...)));
        if ($gone) {
            Activity::log('একেবারে মুছেছেন', Local::digits($gone).'টা অব্যবহৃত ফাইল');
        }
        $kept = count($paths) - $gone;

        return back()->with($gone ? 'ok' : 'notice', trim(($gone ? Local::digits($gone).'টা ফাইল একেবারে মোছা হয়েছে। ' : '').($kept ? Local::digits($kept).'টা মোছা হয়নি: কোথাও ব্যবহার হচ্ছে, বা আগেই মোছা।' : '')));
    }
}
