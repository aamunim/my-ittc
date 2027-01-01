@extends('learn.layout')
@section('title', $one->title())
@php use App\Models\Learn\Recording; use App\Support\Local; $s = $one->subject; $parts = $one->parts ?? []; $now = collect($parts)->last(fn ($p) => $p[0] <= $at); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subject', [$s->id, 'show' => 'recordings']), 'label' => $s->t('name')])
    @unless ($me->isTeacher())@include('learn.fee')@endunless
    <div class="two {{ $s->colour() }}">
        <div>
            @if ($file = $one->drive())<iframe class="vid" id="film" src="https://drive.google.com/file/d/{{ $file }}/preview" title="{{ $one->title() }}" allow="fullscreen; autoplay" allowfullscreen></iframe>
            @else<iframe class="vid" id="film" src="https://www.youtube-nocookie.com/embed/{{ $one->video() }}?rel=0{{ $at ? "&start=$at&autoplay=1" : '' }}" title="{{ $one->title() }}" allow="fullscreen; encrypted-media; picture-in-picture; autoplay" allowfullscreen></iframe>@endif
            <h1 class="under">{{ $one->title() }}</h1>
            <p class="sub">{{ collect([$s->t('name'), $one->when(), $me->isTeacher() ? $one->batch?->label() : null, $me->isTeacher() ? trans_choice(':n trainee opened it|:n trainees opened it', $one->opened, ['n' => Local::digits($one->opened)]) : null])->filter()->join(', ') }}</p>
            <div class="row acts">
                @if ($adds)<a class="btn line" href="{{ route('learn.recording.edit', [$s->id, $one->id]) }}">{{ __('Change') }}</a>@elseif (! $me->isTeacher())<a class="btn line" href="{{ route('learn.ask', ['subject' => $s->id]) }}">{{ __('Ask a question') }}</a>@endif
            </div>
        </div>
        <div class="stk">
            @if ($parts)<section><h2>{{ __('Parts of the class') }}</h2><ul class="ls">@foreach ($parts as $p)<li><a href="{{ route('learn.recording', [$one->id, 'at' => $p[0]]) }}#film" @if ($at && $p === $now) aria-current="true" @endif><span class="tag b">{{ Local::digits(Recording::clock($p[0])) }}</span><span class="grow"><b>{{ $p[1] }}</b></span><x-icon name="play"/></a></li>@endforeach</ul></section>@endif
            @if ($others->isNotEmpty())<section><h2>{{ __('Other recordings') }}</h2><ul class="ls">@foreach ($others as $r)@include('learn.parts.recording')@endforeach</ul></section>@endif
        </div>
    </div>
@endsection
