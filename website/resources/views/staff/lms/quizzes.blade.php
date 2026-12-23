@extends('staff.layout')
@section('title', __('LMS: quizzes'))
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Quizzes and question bank') }}</h1><p>{{ trans_choice(':n quiz in all|:n quizzes in all', $quizzes->total(), ['n' => Local::digits($quizzes->total())]) }}, {{ trans_choice(':n question|:n questions', $bank, ['n' => Local::digits($bank)]) }}</p></div>@if ($subjects->isNotEmpty())<a class="btn" @if ($of) href="{{ route('staff.lms.quiz', ['subject' => $of]) }}" @else href="{{ route('staff.lms.quiz.new') }}" data-pane @endif><x-icon name="plus"/>{{ __('New quiz') }}</a>@endif</div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        @include('staff.lms.quiz-tabs', ['tab' => 'quizzes'])
        @if ($quizzes->isEmpty())<p>{{ __('No quizzes yet. First put questions in the question bank.') }}</p>@endif
        <ul class="cards">@foreach ($quizzes as $z)
            @php [$word, $colour] = $z->stage(); @endphp
            <li class="box card qz"><a id="z{{ $z->id }}" data-fresh href="{{ route('staff.lms.quiz.show', $z) }}" data-pane>
                <span class="ends"><small class="subj {{ $z->subject->colour() }}"><i></i>{{ $z->subject->t('name') }}</small><em class="tag {{ $colour }}">{{ $word }}</em></span>
                <b>{{ $z->t('title') }}</b>
                <span class="nums"><span><b>{{ $z->average === null ? '–' : Local::digits((int) round($z->average)).'%' }}</b><small>{{ __('average') }}</small></span><span><b>{{ Local::digits($z->attempts_count) }}</b><small>{{ __('of :all have taken it', ['all' => Local::digits($z->given)]) }}</small></span></span>
                <small>{{ collect([$z->batch?->label(), $z->about()])->filter()->join(', ') }}</small>
            </a></li>
        @endforeach</ul>
        {{ $quizzes->links('parts.pages') }}
    @endif
@endsection
