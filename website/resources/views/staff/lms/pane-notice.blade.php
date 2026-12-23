{{-- A notice that has gone out: how many have read it, and who has not. One that has not: what it says. --}}
@php use App\Models\Learn\Post; use App\Support\{Learn, Local}; $n = fn ($x) => Local::digits($x); $all = $post->readers_count; $share = $all ? (int) round(100 * $post->read_count / $all) : 0; $sent = (bool) $post->told_at; @endphp
<header><div><h2>{{ $post->title }}</h2><small>{{ $post->forWhom($choices) }}. {{ $sent ? Post::at($post->told_at) : __('Not sent yet') }}, {{ $post->who }}</small></div></header>
<div class="in">
    @if ($sent)<div class="readby"><b>{{ $n($share) }}%</b><span><small>{{ __(':n of :all have read it', ['n' => $n($post->read_count), 'all' => $n($all)]) }}</small><span class="meter"><i style="width:{{ $share }}%"></i></span></span></div>@endif
    @if ($post->body)<div class="text sunk">{{ Learn::text($post->body) }}</div>@endif
    @if ($post->file)<a class="btn line small" href="{{ route('staff.lms.file', $post->file) }}" target="_blank" rel="noopener"><x-icon name="file"/>{{ $post->file->name }}.{{ $post->file->ext }}</a>@endif
    @if ($sent && $unread)
        <h3>{{ __('Not read yet: :n', ['n' => $n($unread)]) }}</h3>
        <ul class="people">@foreach ($some as $r)
            @if ($r->student)<li>@include('staff.lms.face', ['name' => $r->student->name, 'id' => $r->student_id])<span><a href="{{ route('staff.lms.student', $r->student) }}" data-pane>{{ $r->student->name }}</a><small>{{ __('Roll :code', ['code' => $n($r->student->code)]) }}</small></span></li>
            @elseif ($r->teacher)<li>@include('staff.lms.face', ['name' => $r->teacher->t('name'), 'id' => $r->teacher_id])<span><a href="{{ route('staff.lms.teacher', $r->teacher) }}" data-pane>{{ $r->teacher->t('name') }}</a><small>{{ __('Teacher') }}</small></span></li>@endif
        @endforeach</ul>
        @if ($unread > $some->count())<p class="muted">{{ __('And :n more', ['n' => $n($unread - $some->count())]) }}</p>@endif
    @elseif ($sent)<p>{{ __('Everyone has read it.') }}</p>@endif
</div>
@if ($sent)<footer>@if ($unread)<form class="first" method="post" action="{{ route('staff.lms.notice.again', $post) }}">@csrf<button class="btn">{{ __('Remind those who have not') }}</button></form>@endif<form method="post" action="{{ route('staff.lms.notice.back', $post) }}" data-ask="{{ __('Take it back? It goes out of everyone\'s LMS, and who has read it is forgotten.') }}">@csrf<button class="btn line">{{ __('Take it back') }}</button></form></footer>
@else<footer><a class="btn" href="{{ route('staff.lms.notice', $post) }}" data-pane><x-icon name="pen"/>{{ __('Change') }}</a></footer>@endif
