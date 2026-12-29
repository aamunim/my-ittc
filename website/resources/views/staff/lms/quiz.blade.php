{{-- A quiz is made in four steps, all in one form. --}}
@extends('staff.layout')
@section('title', $quiz->exists ? $quiz->t('title') : __('New quiz'))
@php
    use App\Support\{Local, Work};
    $steps = [__('Details'), __('Questions'), __('Rules'), __('Check and save')]; $all = $groups->flatten(1);
    $line = function ($q) use ($right, $picked) { $r = $right->get($q->id); [$word, $colour] = Work::level($r); return compact('q', 'r', 'word', 'colour') + ['on' => in_array($q->id, $picked)]; };
@endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.quizzes') }}">{{ __('Quizzes and question bank') }}</a></p>
    <div class="title"><div><h1>{{ $quiz->exists ? $quiz->t('title') : __('New quiz') }}</h1><p class="subj {{ $subject->colour() }}"><i></i>{{ $subject->t('name') }}</p></div>@unless ($quiz->exists)<a class="btn line" href="{{ route('staff.lms.quiz.new') }}" data-pane>{{ __('Another subject') }}</a>@endunless</div>
    <form method="post" action="{{ $quiz->exists ? route('staff.lms.quiz', $quiz) : route('staff.lms.quiz', ['subject' => $subject->id]) }}" data-send data-guard data-steps>
        @csrf
        <ol class="steps">@foreach ($steps as $i => $name)<li><button type="button" data-to="{{ $i }}"><i>{{ Local::digits($i + 1) }}</i>{{ $name }}</button></li>@endforeach</ol>
        <div class="in">
            <section class="box lms" data-step>
                <label class="fld"><span>{{ __('Title in English') }}</span><input name="title_en" value="{{ $quiz->title_en }}" maxlength="200"></label>
                <label class="fld"><span>{{ __('Title in Bangla') }}</span><input name="title" value="{{ $quiz->title }}" maxlength="200"><small>{{ __('One of the two is enough.') }}</small></label>
                @unless ($begun)<label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All who learn the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($quiz->batch_id === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>@endunless
                <div class="two-of"><label class="fld"><span>{{ __('Opens') }}</span><input type="datetime-local" name="opens_at" value="{{ $quiz->opens_at->format('Y-m-d\TH:i') }}" required></label><label class="fld"><span>{{ __('Closes') }}</span><input type="datetime-local" name="closes_at" value="{{ $quiz->closes_at->format('Y-m-d\TH:i') }}" required></label></div>
            </section>
            <section data-step>
                @if ($begun)<div class="box lms"><p><b>{{ __('Someone has taken it already, so its questions, minutes and batch stay as they are. When you change when it closes, those who are taking it now get that too.') }}</b></p></div>
                @elseif ($all->isEmpty())<div class="box lms"><p>{{ __('This subject has no questions in the bank yet.') }}</p><a class="btn" href="{{ route('staff.lms.bank.question', $subject) }}">{{ __('Add questions') }}</a></div>
                @else
                    <div class="picker">
                        <section class="box lms"><h2>{{ __('Question bank') }}</h2>
                            <div class="sift"><input type="search" data-sift aria-label="{{ __('Search the questions') }}" placeholder="{{ __('Search the questions') }}">@if ($groups->count() > 1)<select data-sift aria-label="{{ __('Chapter') }}"><option value="">{{ __('All chapters') }}</option>@foreach ($groups->keys() as $name)<option>{{ $name }}</option>@endforeach</select>@endif<button type="button" class="btn line small" data-every>{{ __('Add all of these') }}</button></div>
                            <ul data-bank>@foreach ($groups as $name => $some)@foreach ($some->reject(fn ($q) => in_array($q->id, $picked)) as $q)@include('staff.lms.quiz-line', $line($q) + ['chapter' => $name])@endforeach @endforeach</ul></section>
                        <section class="box lms"><h2>{{ __('In this quiz') }} <small data-count></small></h2>
                            <ol data-into data-empty="{{ __('Drag questions here, or press +.') }}">@foreach ($groups as $name => $some)@foreach ($some->filter(fn ($q) => in_array($q->id, $picked)) as $q)@include('staff.lms.quiz-line', $line($q) + ['chapter' => $name])@endforeach @endforeach</ol></section>
                    </div>
                @endif
            </section>
            <section class="box lms" data-step>
                @unless ($begun)<div class="two-of"><label class="fld"><span>{{ __('Minutes') }}</span><input type="number" name="minutes" value="{{ $quiz->minutes }}" min="1" max="300"><small>{{ __('Empty: until it closes.') }}</small></label><label class="fld"><span>{{ __('Questions for each trainee') }}</span><input type="number" name="draws" value="{{ $quiz->draws }}" min="1" max="200"><small>{{ __('Empty: all that are chosen. Fewer: each gets others.') }}</small></label></div>@endunless
                @foreach (['tells_now' => [__('Show the right answers at once'), __('As soon as one finishes. Otherwise when the quiz closes.')], 'counts' => [__('Counts towards the in-course total'), '']] as $flag => [$label, $more])<label class="onoff"><span class="switch"><input type="checkbox" name="{{ $flag }}" value="1" @checked($quiz->$flag)></span><span><b>{{ $label }}</b>@if ($more)<small>{{ $more }}</small>@endif</span></label>@endforeach
                <p class="muted">{{ __('Each trainee takes it once, with the questions and answers in another order.') }}</p>
            </section>
            <section class="box lms" data-step>
                <dl class="sum"><dt>{{ __('Title') }}</dt><dd data-of="title_en title"></dd><dt>{{ __('Subject') }}</dt><dd>{{ $subject->t('name') }}</dd>@unless ($begun)<dt>{{ __('Batch') }}</dt><dd data-of="batch_id"></dd><dt>{{ __('Questions') }}</dt><dd data-count></dd><dt>{{ __('Questions for each trainee') }}</dt><dd data-of="draws" data-none="{{ __('All') }}"></dd><dt>{{ __('Minutes') }}</dt><dd data-of="minutes" data-none="{{ __('Until it closes') }}"></dd>@endunless<dt>{{ __('Opens') }}</dt><dd data-of="opens_at"></dd><dt>{{ __('Closes') }}</dt><dd data-of="closes_at"></dd></dl>
                <label class="onoff"><span class="switch"><input type="checkbox" name="is_published" value="1" @checked($quiz->is_published)></span><span><b>{{ __('Trainees see it') }}</b><small>{{ __('They get a notice when it is first given.') }}</small></span></label>
            </section>
        </div>
        <div class="turn"><button type="button" class="btn line" data-back>{{ __('Back') }}</button><button type="button" class="btn" data-next>{{ __('Next') }}</button><button class="btn" data-last>{{ __('Save') }}</button></div>
    </form>
@endsection
