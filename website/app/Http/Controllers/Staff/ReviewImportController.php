<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Support\Local;
use App\Support\ReviewPlaylist;
use App\Support\Video;
use App\Support\YouTube;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use RuntimeException;

/** Video reviews brought from YouTube: a playlist's link or videos' links, a list to tick, and in. */
class ReviewImportController extends Controller
{
    private const MOST = 30;

    public function __construct(private ReviewPlaylist $playlist) {}

    public function show(Request $request): View
    {
        $from = trim((string) $request->string('from'));
        $found = $new = [];
        $problem = null;
        $list = null;
        if ($from !== '') {
            $links = preg_split('/\s+/', $from);
            $list = count($links) === 1 ? YouTube::playlist($links[0]) : null;
            $ids = array_values(array_unique(array_filter(array_map(Video::id(...), $links))));
            try {
                $found = match (true) {
                    $list !== null => YouTube::inPlaylist($list),
                    ! $ids => throw new RuntimeException(__('This is not a link of a YouTube playlist or video. Give the full link with https://.')),
                    count($ids) > self::MOST => throw new RuntimeException(__('Give up to :x links at a time.', ['x' => Local::digits(self::MOST)])),
                    default => YouTube::videos($ids),
                };
                $new = $this->playlist->missing($found);
            } catch (RuntimeException $e) {
                $problem = $e->getMessage();
            }
        }

        return view('staff.reviews-import', [
            'from' => $from, 'list' => $list, 'found' => $found, 'new' => $new, 'problem' => $problem, 'daily' => $this->playlist->daily(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'videos' => 'array|max:'.self::MOST,
            'videos.*.add' => 'boolean',
            'videos.*.name' => 'required_with:videos.*.add|nullable|string|max:200',
            'videos.*.rating' => 'nullable|integer|min:1|max:5',
            'list' => 'nullable|url:https|max:500',
        ], attributes: ['videos.*.name' => __('Name'), 'videos.*.rating' => __('Rating')]);

        $videos = array_filter($data['videos'] ?? [], fn ($id) => preg_match('/^[\w-]{11}$/', (string) $id), ARRAY_FILTER_USE_KEY);
        $ticked = $this->playlist->missing(array_filter($videos, fn ($v) => $v['add'] ?? false));
        // The first of the list is to be the newest here too.
        foreach (array_reverse($ticked, true) as $id => $video) {
            $this->playlist->add($id, $video['name'], $video['rating'] ?? null, true);
        }
        $said = [];
        if ($ticked) {
            $said[] = trans_choice(':ticked review added.|:ticked reviews added.', count($ticked), ['ticked' => Local::digits(count($ticked))]);
            Activity::log('got from YouTube', trans_choice(':ticked review|:ticked reviews', count($ticked), ['ticked' => Local::digits(count($ticked))]));
        }
        if ($id = YouTube::playlist($data['list'] ?? null)) {
            $this->playlist->markSeen(array_map(strval(...), array_keys($videos)));
            $was = $this->playlist->daily()['id'] ?? null;
            if ($request->boolean('daily') && $was !== $id) {
                $this->playlist->setDaily(['id' => $id, 'url' => $data['list']]);
                $said[] = __('This playlist will now be checked every day.');
                Activity::log('switched on', __('Daily check of the YouTube playlist'));
            } elseif (! $request->boolean('daily') && $was === $id) {
                $said[] = $this->end();
            }
        }

        return redirect()->route('staff.records.index', 'review')->with('ok', implode(' ', $said) ?: __('No video was selected.'));
    }

    public function stop(): RedirectResponse
    {
        return redirect()->route('staff.reviews.import')->with('ok', $this->end());
    }

    private function end(): string
    {
        $this->playlist->setDaily(null);
        Activity::log('switched off', __('Daily check of the YouTube playlist'));

        return __('The daily check of the playlist is off.');
    }
}
