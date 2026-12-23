{{-- A printed sheet: what it shows on one side, and on the other the paper as it will be. --}}
@extends('staff.layout')
@php
    use App\Support\{Local, Results};
    $tab = $sheet === 'tabulation'; $reg = $sheet === 'register';
    [$name, $about] = match ($sheet) {
        'tabulation' => [__('Tabulation sheet'), __('The published marks of a whole batch on landscape sheets')],
        'register' => [__('Attendance register'), __('A month of one subject, as in the class register')],
        default => [__('Result sheet'), __('The published marks of one trainee, or of the whole batch in one PDF')],
    };
    $switches = ['grade' => [__('Grades')], 'attendance' => [__('Attendance')], 'waiting' => [__('Subjects not published yet')], 'parts' => [__('Parts of each subject'), __('Assignments, quizzes, mid-term and practice')], 'place' => [__('Place in the batch')],
        'fill' => [__('Filled from the LMS'), __('Turn off for an empty register to write in')], 'only' => [__('Only class days')]];
@endphp
@section('title', collect([$name, $batch?->label(), $reg ? $subject?->t('name') : null, $reg ? App\Support\Register::month($month) : null, $tab || $all ? null : $who?->code])->filter()->join(', '))
@section('content')
    <div class="title"><div><h1>{{ $name }}</h1><p>{{ $about }}</p></div>
        <p class="saved" data-said role="status"></p>
        @if ($paper)@if ($reg)<a class="btn line" href="{{ route('staff.lms.register.excel', ['batch' => $batch->id, 'subject' => $subject->id, 'month' => $month->format('Y-m')]) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a>@elseif ($tab)<a class="btn line" href="{{ route('staff.lms.tabulation.excel', $batch) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a>@elseif (! $all)<a class="btn line" href="{{ route('staff.lms.result', ['batch' => $batch->id, 'student' => 'all']) }}">{{ __('Whole batch') }}</a>@endif<button type="button" class="btn" data-print><x-icon name="down"/>{{ __('Print or keep as PDF') }}</button>@endif</div>
    @if (! $batch)<p>{{ __('No batch has trainees yet.') }}</p>@else
    <div class="press">
        <div class="wishes">
            <form><label class="fld"><span>{{ __('Batch') }}</span><select name="batch" data-go>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($b->is($batch))>{{ $b->label() }}</option>@endforeach</select></label>
                @if ($reg)<label class="fld"><span>{{ __('Subject') }}</span><select name="subject" data-go>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($s->is($subject))>{{ $s->t('name') }}</option>@endforeach</select></label>
                    <label class="fld"><span>{{ __('Month') }}</span><select name="month" data-go>@foreach ($months->contains(fn ($m) => $m->equalTo($month)) ? $months : $months->push($month) as $m)<option value="{{ $m->format('Y-m') }}" @selected($m->equalTo($month))>{{ App\Support\Register::month($m) }}</option>@endforeach</select></label>@endif
                <noscript><button class="btn line">{{ __('Show') }}</button></noscript></form>
            @unless ($tab || $reg)<form><input type="hidden" name="batch" value="{{ $batch->id }}"><label class="fld"><span>{{ __('Trainee') }}</span><select name="student" data-go><option value="all" @selected($all)>{{ __('Whole batch') }}, {{ Local::digits($people->count()) }}</option>@foreach ($people as $s)<option value="{{ $s->id }}" @selected(! $all && $s->is($who))>{{ Local::digits($s->code) }}, {{ $s->name }}</option>@endforeach</select></label><noscript><button class="btn line">{{ __('Show') }}</button></noscript></form>@endunless
            <form method="post" action="{{ route('staff.lms.sheet.options', $sheet) }}" data-auto>@csrf @method('PUT')
                <fieldset class="fld"><legend>{{ __('Language of the paper') }}</legend><div class="seg">@foreach (['en' => __('English'), 'bn' => __('Bangla')] as $key => $label)<label><input type="radio" name="lang" value="{{ $key }}" @checked($options['lang'] === $key)>{{ $label }}</label>@endforeach</div></fieldset>
                @foreach (array_keys(Results::SHEETS[$sheet]) as $key)<label class="onoff"><span class="switch"><input type="checkbox" name="{{ $key }}" value="1" @checked($options[$key])></span><span><b>{{ $switches[$key][0] }}</b>@isset($switches[$key][1])<small>{{ $switches[$key][1] }}</small>@endisset</span></label>@endforeach
                <fieldset class="fld"><legend>{{ __('Signatures at the bottom') }}</legend>@foreach ([0, 1, 2] as $i)<input name="signs[{{ $i }}]" maxlength="60" value="{{ Results::sign($options['signs'][$i] ?? '') }}" placeholder="{{ $i === 2 ? __('One more, if needed') : __('Who signs') }}" aria-label="{{ __('Signature :n', ['n' => Local::digits($i + 1)]) }}">@endforeach</fieldset>
                <noscript><button class="btn line">{{ __('Save') }}</button></noscript></form>
            @unless ($reg)<div>@unless ($rules->on)<p class="muted">{{ __('Grades and the pass mark are off, so the paper shows neither a grade nor who passed.') }}</p>@endunless<a class="btn line" href="{{ route('staff.lms.rules') }}" data-pane data-saved><x-icon name="tune"/>{{ __('Grades and pass mark') }}</a></div>@endunless
        </div>
        <div>
            @if ($paper)<p class="row"><span class="muted">{{ __('The paper changes as you choose') }}</span><span class="seg" role="group" aria-label="{{ __('Size on the screen') }}" data-fit><button type="button" aria-pressed="true">{{ __('Fit') }}</button><button type="button" aria-pressed="false">{{ __('Full size') }}</button></span></p>
                <div class="table" data-table><div id="papers" data-fresh>{!! $paper !!}</div></div>
            @elseif ($reg)<p class="box">{{ $subject ? __('There is no class of this subject in this month. Turn “Only class days” off to see every day.') : __('No subject is open to this batch yet.') }}</p>
            @else<p class="box">{{ __('No results of this batch are published yet.') }} <a href="{{ route('staff.lms.grades', ['batch' => $batch->id]) }}">{{ __('Marks and results') }}</a></p>@endif
        </div>
    </div>
    @endif
@endsection
