@extends('learn.layout')
@section('title', $title)
@php use App\Support\Local; $tells = $attempt->tells(); $part = (int) round(100 * $attempt->score / max(1, $attempt->out_of)); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <header class="res {{ $part >= 50 ? '' : 'low' }}">
        @include('learn.parts.ring', ['n' => Local::digits($attempt->score), 'of' => ' / '.Local::digits($attempt->out_of)])
        <div><small>{{ $title }}</small><h1>{{ $part >= 80 ? __('Very well done') : ($part >= 50 ? __('Good. A little more practice') : __('Read the lessons again, and it will be better')) }}</h1>
            @unless ($tells)<p>{{ __('The right answers show here once the quiz has closed: :at.', ['at' => App\Models\Learn\Quiz::at($attempt->quiz->tellsAt())]) }}</p>@endunless
            @if (! $attempt->quiz_id)<form method="post" action="{{ route('learn.practise', $attempt->subject_id) }}">@csrf <button class="btn sun">{{ __('Practise again') }}</button></form>@endif</div>
    </header>
    @if ($tells)
        <h2 class="gap">{{ __('Your answers') }}</h2>
        <ol class="an">
        @foreach ($attempt->sheet as $i => $q)
            @php $mine = $attempt->answers[$i] ?? null; $right = $mine === $q['right']; @endphp
            <li @class(['ok' => $right])><i aria-hidden="true">@if ($right)<x-icon name="done"/>@else{{ Local::digits($i + 1) }}@endif</i><div><h3>{{ $q['body'] }}</h3>
                @if ($right)<p>{{ $q['options'][$mine] }} <small>{{ __('Your answer, right') }}</small></p>
                @else
                    @if ($mine === null)<p><small>{{ __('You did not answer it.') }}</small></p>@else<p class="no"><s>{{ $q['options'][$mine] }}</s> <small>{{ __('Your answer') }}</small></p>@endif
                    <p><b>{{ $q['options'][$q['right']] }}</b> <small>{{ __('The right answer') }}</small></p>
                @endif
                @if ($q['why'])<div class="prose">{{ App\Support\Learn::text($q['why']) }}</div>@endif
                @if ($lesson = $again[$q['id']] ?? null)<a class="lk" href="{{ route('learn.lesson', $lesson->id) }}">{{ __('Read the lesson again: :title', ['title' => $lesson->t('title')]) }}</a>@endif</div>
            </li>
        @endforeach
        </ol>
    @endif
@endsection
