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
                    ! $ids => throw new RuntimeException('এটা YouTube-এর প্লেলিস্ট বা ভিডিওর লিংক নয়। https:// সহ পুরো লিংক দিন।'),
                    count($ids) > self::MOST => throw new RuntimeException('একবারে '.Local::digits(self::MOST).'টা পর্যন্ত লিংক দিন।'),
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
        ], attributes: ['videos.*.name' => 'নাম', 'videos.*.rating' => 'রেটিং']);

        $videos = array_filter($data['videos'] ?? [], fn ($id) => preg_match('/^[\w-]{11}$/', (string) $id), ARRAY_FILTER_USE_KEY);
        $ticked = $this->playlist->missing(array_filter($videos, fn ($v) => $v['add'] ?? false));
        // The first of the list is to be the newest here too.
        foreach (array_reverse($ticked, true) as $id => $video) {
            $this->playlist->add($id, $video['name'], $video['rating'] ?? null, true);
        }
        $said = [];
        if ($ticked) {
            $said[] = Local::digits(count($ticked)).'টা রিভিউ যোগ হয়েছে।';
            Activity::log('YouTube থেকে এনেছেন', Local::digits(count($ticked)).'টা রিভিউ');
        }
        if ($id = YouTube::playlist($data['list'] ?? null)) {
            $this->playlist->markSeen(array_map(strval(...), array_keys($videos)));
            $was = $this->playlist->daily()['id'] ?? null;
            if ($request->boolean('daily') && $was !== $id) {
                $this->playlist->setDaily(['id' => $id, 'url' => $data['list']]);
                $said[] = 'এখন থেকে রোজ এই প্লেলিস্ট দেখা হবে।';
                Activity::log('চালু করেছেন', 'রোজ YouTube প্লেলিস্ট দেখা');
            } elseif (! $request->boolean('daily') && $was === $id) {
                $said[] = $this->end();
            }
        }

        return redirect()->route('staff.records.index', 'review')->with('ok', implode(' ', $said) ?: 'কোনো ভিডিও বাছাই করা হয়নি।');
    }

    public function stop(): RedirectResponse
    {
        return redirect()->route('staff.reviews.import')->with('ok', $this->end());
    }

    private function end(): string
    {
        $this->playlist->setDaily(null);
        Activity::log('বন্ধ করেছেন', 'রোজ YouTube প্লেলিস্ট দেখা');

        return 'রোজ প্লেলিস্ট দেখা বন্ধ হয়েছে।';
    }
}
