@extends('staff.layout')
@section('title', __('LMS: question bank'))
@php use App\Support\{Local, Work}; $sub = $of?->id; $go = fn (?string $look) => route('staff.lms.bank', array_filter(['subject' => $sub, 'chapter' => $chapter, 'q' => $words, 'look' => $look])); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Quizzes and question bank') }}</h1><p>{{ trans_choice(':n quiz in all|:n quizzes in all', $quizzes, ['n' => Local::digits($quizzes)]) }}, {{ trans_choice(':n question|:n questions', $questions->total(), ['n' => Local::digits($questions->total())]) }}</p></div>@if ($subjects->isNotEmpty())<a class="btn" href="{{ $of ? route('staff.lms.bank.question', $of) : route('staff.lms.bank.new') }}" data-pane><x-icon name="plus"/>{{ __('Add questions') }}</a>@endif</div>
    @include('staff.lms.quiz-tabs', ['tab' => 'bank', 'of' => $sub])
    <div class="tools"><form class="find" role="search">@if ($look)<input type="hidden" name="look" value="{{ $look }}">@endif @if ($of)<input type="hidden" name="subject" value="{{ $sub }}">@if ($of->chapters->isNotEmpty())<select name="chapter" aria-label="{{ __('Chapter') }}" data-go><option value="">{{ __('All chapters') }}</option>@foreach ($of->chapters as $c)<option value="{{ $c->id }}" @selected($chapter === $c->id)>{{ $c->t('title') }}</option>@endforeach</select>@endif @endif<input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
        @if ($of)<span class="row"><a class="btn line" href="{{ route('staff.lms.bank.import', $of) }}" data-pane><x-icon name="up"/>{{ __('From Excel') }}</a>@if ($questions->total())<a class="btn line" href="{{ route('staff.lms.bank.excel', $of) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a>@endif</span>@endif</div>
    @if ($look || $twice || $odd->isNotEmpty())<nav class="chips" aria-label="{{ __('Questions to look at') }}"><a href="{{ $go(null) }}" @unless ($look) aria-current="true" @endunless>{{ __('All') }}</a><a href="{{ $go('odd') }}" @if ($look === 'odd') aria-current="true" @endif>{{ __('Look again') }} {{ Local::digits($odd->count()) }}</a><a href="{{ $go('twice') }}" @if ($look === 'twice') aria-current="true" @endif>{{ __('The same twice') }} {{ Local::digits(count($twice)) }}</a></nav>@endif
    @if ($look)<p class="muted">{{ $look === 'odd' ? __('From how trainees answered, something about these may be wrong. Open one to change it, or to say that it is right as it is.') : __('Those with the same words and the same right answer stand one after another. Tick what is not needed and delete it.') }}</p>@endif
    @if ($questions->isEmpty())<p>{{ $look ? __('Nothing to look at here.') : __('No questions here yet.') }}</p>@else
        <div class="box over"><table class="tbl ppl">
            <thead><tr><th><input type="checkbox" data-all aria-label="{{ __('Choose all') }}"></th><th>{{ __('Question') }}</th>@unless ($of)<th>{{ __('Subject') }}</th>@endunless<th>{{ __('Level') }}</th><th class="n">{{ __('Right') }}</th><th class="n">{{ __('Quizzes') }}</th><th>{{ __('Practice') }}</th></tr></thead>
            <tbody>@foreach ($questions as $q)
                @php $r = $right->get($q->id); [$word, $colour] = Work::level($r); @endphp
                <tr><td><input type="checkbox" form="bulk" name="ids[]" value="{{ $q->id }}" aria-label="{{ __('Choose :name', ['name' => Str::limit($q->body, 60)]) }}"></td>
                    <td><a class="pers" href="{{ route('staff.lms.bank.question', [$q->subject_id, $q->id]) }}" data-pane><span><b>{{ Str::limit($q->body, 160) }}</b><small>{{ collect([$q->options[0], $q->chapter?->t('title')])->filter()->join(', ') }}</small>@if ($why = $odd->get($q->id))<small class="odd"><em class="tag r">{{ __('Look again') }}</em> {{ $why }}</small>@endif</span></a></td>
                    @unless ($of)<td data-l="{{ __('Subject') }}"><small class="subj {{ $q->subject->colour() }}"><i></i>{{ $q->subject->t('name') }}</small></td>@endunless
                    <td data-l="{{ __('Level') }}"><em class="tag {{ $colour }}">{{ $word }}</em></td><td class="n" data-l="{{ __('Right') }}">{{ $r ? Local::digits($r['percent']).'%' : '–' }}</td><td class="n" data-l="{{ __('Quizzes') }}">{{ Local::digits($q->quizzes_count) }}</td><td data-l="{{ __('Practice') }}">{{ $q->in_practice ? __('Yes') : __('No') }}</td></tr>
            @endforeach</tbody>
        </table></div>
        {{ $questions->links('parts.pages') }}
        <form id="bulk" class="bulk" method="post" action="{{ route('staff.lms.bank.bulk') }}" hidden>@csrf<b></b><button class="btn" name="do" value="practice">{{ __('Use for practice') }}</button><button class="btn" name="do" value="none">{{ __('Not for practice') }}</button><button class="btn" name="do" value="delete" data-confirm="{{ __('Delete the chosen questions?') }}">{{ __('Delete') }}</button></form>
    @endif
@endsection
