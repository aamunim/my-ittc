@extends('staff.layout')
@section('title', __('LMS: notices'))
@php
    use App\Models\Learn\Post; use App\Support\Local;
    $n = fn ($x) => Local::digits($x);
    $empty = ['sent' => __('No notice has been sent yet.'), 'later' => __('No notice waits for its time.'), 'draft' => __('No drafts.')];
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Notices') }}</h1><p>{{ __('They reach the LMS, and the phones of those who have the app.') }}</p></div><a class="btn" href="{{ route('staff.lms.notice') }}" data-pane><x-icon name="plus"/>{{ __('New notice') }}</a></div>
    <nav class="chips" aria-label="{{ __('Which notices') }}">@foreach (['sent' => __('Sent'), 'later' => __('Goes out later'), 'draft' => __('Drafts'), 'remind' => __('Remind')] as $key => $label)<a href="{{ route('staff.lms.notices', ['show' => $key]) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} <small>{{ $n($counts[$key]) }}</small></a>@endforeach</nav>
    @if ($show === 'remind')
        <section class="box lms">
            <h2>{{ __('Who is late, and one press to remind them') }}</h2>
            <p class="muted">{{ __('Nobody is reminded twice in a day.') }}</p>
            @if ($reminders->isEmpty())<p>{{ __('Nobody is late with anything.') }}</p>@else
                <ul class="rows late-with">@foreach ($reminders as $r)
                    <li><x-icon :name="$r->icon"/><span><b>{{ $r->title }}</b><small>{{ $r->about }}</small></span><span class="howmany"><b>{{ $n($r->ids->count()) }}</b> {{ $r->words }}</span>
                        @if ($r->done)<em class="tag g">{{ __('Reminded today') }}</em>@else<form method="post" action="{{ route('staff.lms.remind') }}">@csrf<input type="hidden" name="key" value="{{ $r->key }}"><button class="btn line small" aria-label="{{ __('Remind them: :what', ['what' => $r->title]) }}">{{ __('Remind them') }}</button></form>@endif</li>
                @endforeach</ul>
            @endif
        </section>
    @elseif ($posts->isEmpty())<p>{{ $empty[$show] }}</p>
    @else
        <ul class="posts">@foreach ($posts as $post)
            @php $sent = (bool) $post->told_at; $top = $post->told_at?->addDays(Post::ON_TOP); @endphp
            <li><a class="box" href="{{ $sent ? route('staff.lms.notice.show', $post) : route('staff.lms.notice', $post) }}" data-pane>
                <span class="tag b"><x-icon :name="$show === 'later' ? 'calendar' : 'bell'"/></span>
                <span><b>{{ $post->title }}</b> @if ($sent && $post->is_pinned && $top->isFuture())<em class="tag b">{{ __('On top until :day', ['day' => Local::shortDate($top)]) }}</em>@endif
                    <small>{{ $post->forWhom($choices) }}. {{ match ($show) { 'sent' => Post::at($post->told_at), 'later' => __('Goes out :at', ['at' => Post::at($post->goes_at)]), default => __('Written :at', ['at' => Post::at($post->updated_at)]) } }}@if ($post->file), {{ __('with a file') }}@endif</small></span>
                @if ($sent)<span><small>{{ __(':n of :all have read it', ['n' => $n($post->read_count), 'all' => $n($post->readers_count)]) }}</small><span class="meter"><i style="width:{{ $post->readers_count ? round(100 * $post->read_count / $post->readers_count) : 0 }}%"></i></span></span>
                @else<em class="tag y">{{ __('Not sent yet') }}</em>@endif
            </a></li>
        @endforeach</ul>{{ $posts->links('parts.pages') }}
    @endif
@endsection
