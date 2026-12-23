@extends('learn.layout')
@section('title', $lesson->t('title'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subject', $subject->id), 'label' => $subject->t('name')])
    @unless ($me->isTeacher())@include('learn.fee')@endunless
    <div class="two {{ $subject->colour() }}">
        <div>
            @if ($lesson->kind === 'video' && ($video = App\Support\Video::id($lesson->link)))
                <iframe class="vid" src="https://www.youtube-nocookie.com/embed/{{ $video }}?rel=0" title="{{ $lesson->t('title') }}" allow="fullscreen; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>
            @elseif ($lesson->kind === 'file' && $lesson->file)
                @include('learn.parts.viewer', ['src' => route('learn.lesson.file', $lesson->id), 'place' => "l$lesson->id"])
            @endif
            <h1 @if ($lesson->kind !== 'text') class="under" @endif>{{ $lesson->t('title') }}</h1>
            <p class="sub">{{ $lesson->chapter->t('title') }}, {{ $lesson->about() }}</p>
            <div class="prose">{{ App\Support\Learn::text($lesson->body) }}</div>
            <div class="row acts">
                @if ($mine)
                    <form method="post" action="{{ route('learn.lesson.done', $lesson->id) }}">@csrf<input type="hidden" name="done" value="{{ $mine->done_at ? 0 : 1 }}"><button class="btn {{ $mine->done_at ? 'line' : 'blue' }}" @if ($mine->done_at) title="{{ __('Press to undo') }}" @endif>{{ $mine->done_at ? '✓ '.__('Finished') : __('Mark as finished') }}</button></form>
                @elseif ($adds)
                    <a class="btn line" href="{{ route('learn.lesson.edit', [$subject->id, $lesson->id]) }}">{{ __('Change') }}</a>
                @endif
                @if ($lesson->kind === 'file')<a class="btn line" href="{{ route('learn.lesson.file', [$lesson->id, 'download' => 1]) }}"><x-icon name="down"/>PDF</a>@endif
            </div>
            @if ($next)<a class="nextup" href="{{ route('learn.lesson', $next->id) }}"><span class="grow"><small>{{ __('Next lesson') }}</small><b>{{ $next->t('title') }}</b></span><em><x-icon name="go"/></em></a>@endif
            @if ($materials->isNotEmpty() || $adds)
                <section class="gap">
                    <h2>{{ __('Materials for this lesson') }}</h2>
                    @if ($materials->isNotEmpty())<ul class="ls">@foreach ($materials as $m)@include('learn.parts.material')@endforeach</ul>@endif
                    @if ($adds)<a class="btn line sm" href="{{ route('learn.material.edit', [$subject->id, 'lesson' => $lesson->id]) }}">{{ __('Add a material') }}</a>@endif
                </section>
            @endif
            <section class="gap">
                <h2>{{ __('Questions on this lesson') }}</h2>
                @if ($questions->isEmpty())<p>{{ __('No questions yet.') }}</p>@else<ul>@foreach ($questions as $q)@include('learn.parts.question')@endforeach</ul>@endif
                @if ($mine)<a class="btn line sm" href="{{ route('learn.ask', ['lesson' => $lesson->id]) }}">{{ __('Ask a question') }}</a>@endif
            </section>
        </div>
        <div class="stk">
            @if ($mine)
                <section class="card">
                    <h2>{{ __('My notes') }}</h2>
                    <textarea rows="9" maxlength="20000" data-note="{{ route('learn.lesson.note', $lesson->id) }}" data-ok="{{ __('Saved. Only you can see it.') }}" data-bad="{{ __('Not saved. Please check the internet.') }}" placeholder="{{ __('Write what you want to remember') }}" aria-label="{{ __('My notes') }}">{{ $mine->note }}</textarea>
                    <small role="status">{{ __('Saved as you type. Only you can see it.') }}</small>
                </section>
            @endif
            <section class="path"><h2>{{ $lesson->chapter->t('title') }}</h2><div class="ch"><ul>@foreach ($chapter as $l) @php $isDone = in_array($l->id, $finished); @endphp<li @class(['done' => $isDone, 'nx' => $l->is($lesson)])><a href="{{ route('learn.lesson', $l->id) }}" @if ($l->is($lesson)) aria-current="page" @endif><x-icon :name="$isDone ? 'done' : $l->icon()"/><span class="grow"><b>{{ $l->t('title') }}</b><small>{{ $l->about() }}</small></span></a></li>@endforeach</ul></div></section>
        </div>
    </div>
@endsection
