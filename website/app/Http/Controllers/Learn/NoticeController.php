<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\PostReader;
use App\Support\Learn;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** A notice from the college, to one of those it was sent to. Opening it is reading it. */
class NoticeController extends Controller
{
    public function show(int $id): View|RedirectResponse
    {
        $me = Learn::me();
        $post = Post::find($id);
        $mine = PostReader::of($me)->where('post_id', $id)->first();
        if (! $post || ! $mine) {
            return redirect()->route('learn.notices')->with('notice', __('This notice is not here any more.'));
        }
        if (! $mine->read_at) {
            $mine->update(['read_at' => now()]);
        }
        $post->notices()->where($me->isTeacher() ? 'teacher_id' : 'student_id', $me->id)->whereNull('read_at')->update(['read_at' => now()]);
        view()->share('unread', Notice::of($me)->whereNull('read_at')->count());

        return view('learn.notice', ['post' => $post]);
    }

    public function file(int $id): BinaryFileResponse
    {
        abort_unless(PostReader::of(Learn::me())->where('post_id', $id)->exists(), 404);

        return (Post::findOrFail($id)->file ?? abort(404))->send(true);
    }
}
