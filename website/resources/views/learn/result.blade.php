@extends('learn.layout')
@section('title', $title)
@php use App\Support\Local; $tells = $attempt->tells(); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <h1>{{ $title }}</h1>
    <p class="mk res">{{ Local::digits($attempt->score) }}<em> / {{ Local::digits($attempt->out_of) }}</em></p>
    @unless ($tells)<p>{{ __('The right answers show here once the quiz has closed: :at.', ['at' => App\Models\Learn\Quiz::at($attempt->quiz->closes_at)]) }}</p>@endunless
    @if (! $attempt->quiz_id)<form method="post" action="{{ route('learn.practise', $attempt->subject_id) }}">@csrf <button class="btn blue">{{ __('Practise again') }}</button></form>@endif
    @if ($tells)
        @foreach ($attempt->sheet as $i => $q)
            @php $mine = $attempt->answers[$i] ?? null; @endphp
            <section class="gap qres"><h3>{{ Local::digits($i + 1) }}. {{ $q['body'] }}</h3>
                @foreach ($q['options'] as $j => $option)
                    @if ($j === $q['right'] || $j === $mine)<div class="opt {{ $j === $q['right'] ? 'ok' : 'no' }}"><b aria-hidden="true">{{ $j === $q['right'] ? '✓' : '✗' }}</b><span class="grow">{{ $option }}</span><small>{{ $j === $q['right'] ? ($j === $mine ? __('Your answer, right') : __('The right answer')) : __('Your answer') }}</small></div>@endif
                @endforeach
                @if ($mine === null)<p><small>{{ __('You did not answer it.') }}</small></p>@endif
                @if ($q['why'])<div class="prose">{{ App\Support\Learn::text($q['why']) }}</div>@endif
            </section>
        @endforeach
    @endif
@endsection
