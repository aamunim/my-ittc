<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Binned;
use App\Support\Bin;
use App\Support\Local;
use App\Support\Panel;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** What was deleted in the LMS and the teachers' repository, and who changed what there. */
class BinController extends Controller
{
    private const DID = ['added', 'changed', 'deleted'];

    public function index(): View
    {
        // What went along can be long, and the list does not show it.
        return view('staff.lms.bin', ['all' => Binned::latest('id')->paginate(40, ['id', 'kind', 'title', 'place', 'by', 'created_at'])]);
    }

    public function restore(Request $request): RedirectResponse
    {
        $back = 0;
        $why = [];
        // The last deleted first: what stood in it was deleted before it.
        foreach ($this->chosen($request) as $id) {
            if (! $one = Binned::find($id)) {
                continue;
            }
            if ($no = Bin::restore($one)) {
                $why[] = "$one->title: $no";
            } else {
                $back++;
                Activity::log('brought back from trash', 'LMS '.Bin::kind($one->kind)[1].": $one->title");
            }
        }
        $said = $back ? __(':done: :records.', ['records' => Local::digits($back), 'done' => __('Brought back')]) : '';

        return back()->with($why || ! $back ? 'notice' : 'ok', trim($said.' '.implode(' ', $why)) ?: __('These are no longer in the trash.'));
    }

    public function wipe(Request $request): RedirectResponse
    {
        $all = Binned::findMany($this->chosen($request));
        foreach ($all as $one) {
            Bin::wipe($one);
            Activity::log('deleted for good', 'LMS '.Bin::kind($one->kind)[1].": $one->title");
        }

        return back()->with('ok', __(':done: :records.', ['records' => Local::digits($all->count()), 'done' => __('Deleted for good')]));
    }

    private function chosen(Request $request): array
    {
        $ids = array_map(intval(...), $request->validate(['ids' => 'required|array|max:100', 'ids.*' => 'integer'])['ids']);
        rsort($ids);

        return $ids;
    }

    public function log(Request $request): View
    {
        $data = $request->validate(['q' => 'nullable|string|max:80', 'who' => 'nullable|string|max:255', 'did' => ['nullable', Rule::in(self::DID)], 'day' => 'nullable|date_format:Y-m-d']);
        $lms = fn () => Activity::where(fn ($q) => $q->where('is_lms', true)->orWhere('subject', 'like', 'LMS%'));
        $rows = $lms()->when($data['who'] ?? null, fn ($q, $who) => $q->where('staff_name', $who))->when($data['did'] ?? null, fn ($q, $did) => $q->where('action', $did))
            ->when($data['q'] ?? null, fn ($q, $words) => Panel::like($q, ['subject', 'staff_name'], $words))
            ->when($data['day'] ?? null, fn ($q, $day) => $q->whereBetween('created_at', [CarbonImmutable::parse($day)->startOfDay(), CarbonImmutable::parse($day)->endOfDay()]));

        return view('staff.lms.log', ['rows' => $rows->latest('id')->paginate(50)->withQueryString(), 'people' => $lms()->distinct()->orderBy('staff_name')->pluck('staff_name'), 'actions' => self::DID, 'of' => $data]);
    }
}
