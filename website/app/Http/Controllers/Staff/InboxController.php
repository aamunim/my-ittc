<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Message;
use App\Support\Panel;
use App\Support\Site;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** The contact form's messages: a list, and beside it the open one. */
class InboxController extends Controller
{
    public function __construct(private Site $site) {}

    public function index(Request $request): View
    {
        return $this->inbox($request);
    }

    public function show(Request $request, Message $message): View
    {
        if (! $message->seen_at) {
            $message->update(['seen_at' => now()]);
        }

        return $this->inbox($request, $message);
    }

    /** Saves the staff's note, and marks the message as answered or as waiting again when that button was pressed. */
    public function update(Request $request, Message $message): RedirectResponse
    {
        $data = $request->validate(['note' => 'nullable|string|max:2000', 'answered' => 'nullable|boolean'], [], ['note' => 'নোট']);
        if ($request->exists('note')) {
            $message->note = $data['note'];
        }
        if ($request->exists('answered')) {
            $answered = $request->boolean('answered');
            $message->answered_at = $answered ? now() : null;
            $message->answered_by = $answered ? mb_substr(session('staff.name'), 0, 255) : null;
        }
        $message->save();

        return back()->with('ok', match (true) {
            ! $request->exists('answered') => 'নোট সেভ হয়েছে।',
            $answered => 'বার্তাটা শেষ হিসেবে রাখা হয়েছে।',
            default => 'বার্তাটা আবার অপেক্ষায় রাখা হয়েছে।',
        });
    }

    public function destroy(Message $message): RedirectResponse
    {
        $message->delete();
        Activity::log('ট্র্যাশে রেখেছেন', 'যোগাযোগের একটা বার্তা');

        return redirect()->route('staff.messages')->with('ok', 'বার্তাটা ট্র্যাশে রাখা হয়েছে।')->with('undo', ["message-$message->id"]);
    }

    public function replies(): View
    {
        return view('staff.replies', ['replies' => $this->ready()]);
    }

    public function saveReplies(Request $request): RedirectResponse
    {
        $replies = $request->validate([
            'replies' => 'required|array|max:15',
            'replies.*.title' => 'nullable|string|max:60|required_with:replies.*.text',
            'replies.*.text' => 'nullable|string|max:1000|required_with:replies.*.title',
        ], ['required_with' => 'প্রতিটা উত্তরে নাম আর লেখা দুটোই দিন।'], ['replies.*.title' => 'নাম', 'replies.*.text' => 'লেখা'])['replies'];
        $this->site->save('replies', json_encode(array_values(array_filter($replies, fn ($r) => filled($r['text'] ?? null))), JSON_UNESCAPED_UNICODE));
        Activity::log('বদলেছেন', 'তৈরি উত্তর');

        return back()->with('ok', 'তৈরি উত্তরগুলো সেভ হয়েছে।');
    }

    private function inbox(Request $request, ?Message $open = null): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $shows = ['' => 'সব', 'waiting' => 'উত্তর বাকি', 'done' => 'শেষ'];
        $show = isset($shows[(string) $request->string('show')]) ? (string) $request->string('show') : '';
        $messages = Message::when($words !== '', fn ($q) => Panel::like($q, ['name', 'contact', 'body', 'note'], $words))
            ->when($show === 'waiting', fn ($q) => $q->whereNull('answered_at'))
            ->when($show === 'done', fn ($q) => $q->whereNotNull('answered_at'))
            ->orderByRaw('answered_at is not null')->latest('id')->paginate(30)->withPath(route('staff.messages'))->withQueryString();

        return view('staff.messages', [
            'messages' => $messages, 'open' => $open, 'words' => $words, 'shows' => $shows, 'show' => $show,
            'replies' => $open ? $this->ready() : [],
            'kept' => array_filter(['show' => $show, 'q' => $words, 'page' => $messages->currentPage() > 1 ? $messages->currentPage() : null]),
        ]);
    }

    /** The answers staff keep ready: [[title, text]]. */
    private function ready(): array
    {
        $saved = json_decode($this->site->raw('replies') ?? '', true);

        return is_array($saved) ? $saved : [
            ['title' => 'ভর্তি ও ফি', 'text' => 'আসসালামু আলাইকুম। ভর্তির নিয়ম আর ফি এখানে পাবেন: '.url('/bn/admission')],
            ['title' => 'প্রসপেক্টাস', 'text' => 'আসসালামু আলাইকুম। আমাদের প্রসপেক্টাস এখানে পাবেন: '.url('/bn/e-prospectus')],
        ];
    }
}
