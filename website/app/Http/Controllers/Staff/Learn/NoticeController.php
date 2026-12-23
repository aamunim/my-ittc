<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\File;
use App\Models\Learn\Post;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Reminders;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** The notices of the LMS: written, sent now or later, who has read them, and reminders to those who are late. */
class NoticeController extends Controller
{
    public const SHOWS = ['sent', 'later', 'draft', 'remind'];

    public function index(Request $request): View
    {
        Post::sendDue();
        $show = in_array($request->query('show'), self::SHOWS) ? $request->query('show') : 'sent';
        $reminders = Reminders::all();

        return view('staff.lms.notices', [
            'show' => $show, 'reminders' => $reminders, 'choices' => Post::choices(),
            'counts' => ['remind' => $reminders->where('done', false)->count()] + collect(['sent', 'later', 'draft'])->mapWithKeys(fn ($s) => [$s => Post::in($s)->count()])->all(),
            'posts' => $show === 'remind' ? null : Post::in($show)->with('file')->withCount(['readers', 'readers as read_count' => fn ($q) => $q->whereNotNull('read_at')])
                ->orderBy(['sent' => 'told_at', 'later' => 'goes_at', 'draft' => 'updated_at'][$show], $show === 'later' ? 'asc' : 'desc')->orderByDesc('id')->paginate(20)->withQueryString(),
        ]);
    }

    public function show(Post $post): View
    {
        $unread = $post->readers()->whereNull('read_at');

        return Panel::beside('staff.lms.pane-notice', [
            'post' => $post->load('file')->loadCount(['readers', 'readers as read_count' => fn ($q) => $q->whereNotNull('read_at')]), 'choices' => Post::choices(), 'unread' => $unread->count(),
            'some' => $unread->with('student', 'teacher')->orderBy('id')->limit(60)->get(),
        ], $post->title, self::from($post));
    }

    public function edit(?Post $post = null): View
    {
        // One that has gone out is taken back first.
        if ($post?->told_at) {
            return $this->show($post);
        }
        $choices = Post::choices();

        return Panel::beside('staff.lms.pane-notice-form', [
            'post' => $post ?? new Post(['to' => ['all']]), 'choices' => $choices,
            'behind' => array_map(fn ($to) => (($of = Post::behind($to))[1])->map(fn ($id) => $of[0][0].$id)->join(','), array_combine(array_keys($choices), array_keys($choices))),
        ], $post?->title ?? __('New notice'), self::from($post));
    }

    public function save(Request $request, ?Post $post = null): RedirectResponse
    {
        $draft = $request->input('as') === 'draft';
        $later = ! $draft && $request->input('when') === 'later';
        $data = $request->validate([
            'title' => 'required|string|max:120', 'body' => 'nullable|string|max:5000', 'to' => [$draft ? 'nullable' : 'required', 'array'], 'to.*' => ['string', Rule::in(array_keys(Post::choices()))],
            'goes_at' => $later ? 'required|date_format:Y-m-d\TH:i|after:now|before:+1 year' : 'nullable', 'file' => 'nullable|file',
        ], ['title.*' => __('Please write the title.'), 'to.*' => __('Please choose who gets it.'), 'goes_at.*' => __('Please give a day and time that is still to come.')]);
        $file = $request->hasFile('file') ? File::keep($request->file('file'), ['pdf', ...File::PICTURES]) : null;
        $post ??= new Post;
        $new = ! $post->exists;
        $old = null;
        try {
            DB::transaction(function () use ($request, &$post, $data, $draft, $later, $file, &$old) {
                if ($post->exists) {
                    $post = Post::lockForUpdate()->findOrFail($post->id);
                    // Its time came while it was being changed.
                    if ($post->told_at) {
                        throw ValidationException::withMessages(['title' => __('It has gone out in the meantime. Take it back first to change it.')]);
                    }
                }
                if ($file || $request->boolean('no_file')) {
                    $old = $post->file;
                    $post->file_id = $file?->id;
                }
                $post->fill(Arr::only($data, ['title', 'body']) + ['body' => null, 'to' => array_values(array_unique($data['to'] ?? [])), 'is_pinned' => $request->boolean('is_pinned'), 'who' => mb_substr(session('staff.name'), 0, 150),
                    'goes_at' => $draft ? null : ($later ? CarbonImmutable::parse($data['goes_at']) : now())])->save();
            });
        } catch (\Throwable $e) {
            $file?->delete();
            throw $e;
        }
        $old?->delete();
        Activity::log($new ? 'added' : 'changed', __('LMS notice: :title', ['title' => $post->title]));
        if ($draft || $later) {
            return self::to($draft ? 'draft' : 'later', $draft ? __('Kept as a draft.') : __('It goes out :at.', ['at' => Post::at($post->goes_at)]));
        }
        // A trainee's page may have sent it a moment before: the count is of those it reached.
        $post->send();
        $n = $post->readers()->count();
        Activity::log('changed', __('LMS notice sent: :title', ['title' => $post->title]));

        return self::to('sent', trans_choice('Sent to :n person.|Sent to :n people.', $n, ['n' => Local::digits($n)]));
    }

    public function again(Post $post): RedirectResponse
    {
        abort_unless((bool) $post->told_at, 404);

        return back()->with('ok', self::reminded($post->again()));
    }

    public function takeBack(Post $post): RedirectResponse
    {
        $post->takeBack();
        Activity::log('changed', __('LMS notice taken back: :title', ['title' => $post->title]));

        return self::to('draft', __('Nobody sees it any more. It is a draft now.'));
    }

    public function delete(Post $post): RedirectResponse
    {
        if ($post->told_at) {
            return back()->with('notice', __('It has been sent. Take it back first.'));
        }
        $show = $post->state();
        $file = $post->file;
        $post->delete();
        $file?->delete();
        Activity::log('deleted', __('LMS notice: :title', ['title' => $post->title]));

        return self::to($show, __('The notice is deleted.'));
    }

    public function remind(Request $request): RedirectResponse
    {
        $n = Reminders::send((string) $request->input('key'));

        return $n === null ? self::to('remind')->with('notice', __('Nobody is late with it any more.')) : self::to('remind', self::reminded($n));
    }

    private static function reminded(int $n): string
    {
        return $n ? trans_choice(':n person is reminded.|:n people are reminded.', $n, ['n' => Local::digits($n)]) : __('All of them have been reminded today. Nobody is reminded twice in a day.');
    }

    private static function to(string $show, ?string $ok = null): RedirectResponse
    {
        return redirect()->route('staff.lms.notices', ['show' => $show])->with('ok', $ok);
    }

    private static function from(?Post $post): array
    {
        return [__('Notices'), route('staff.lms.notices', ['show' => $post?->state() ?? 'sent'])];
    }
}
