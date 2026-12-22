@extends('staff.layout')
@section('title', $class->exists ? __('Change the class') : __('New class'))
@php use App\Support\{Learn, Local}; $c = $class; $every = old('every', $c->on_day ? 'once' : 'week'); $off = $day ? $c->offs->first(fn ($o) => $o->day->toDateString() === $day) : null; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.routine') }}">{{ __('Routine') }}</a></p>
    <h1>{{ $c->exists ? $c->subject->t('name') : __('New class') }}</h1>
    @if ($day)
        <section class="box lms"><h2>{{ Learn::day(\Carbon\CarbonImmutable::parse($day)) }}, {{ Local::date(\Carbon\CarbonImmutable::parse($day)) }}</h2>
            <form class="line-form" method="post" action="{{ route('staff.lms.class.off', $c) }}">@csrf<input type="hidden" name="day" value="{{ $day }}">
                @if ($off)<p>{{ __('Cancelled on this day:why.', ['why' => $off->why ? ': '.$off->why : '']) }}</p><button class="btn" name="back" value="1">{{ __('Hold it after all') }}</button>
                @else<label>{{ __('Why it is cancelled (optional)') }}<input name="why" maxlength="200"></label><button class="btn">{{ __('Cancel the class of this day only') }}</button>@endif</form></section>
    @endif
    <form method="post" action="{{ route('staff.lms.class', array_filter([$c->id])) }}" data-guard>
        @csrf
        <fieldset>
            <label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id" required><option value="">{{ __('Choose') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $c->subject_id) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All batches of the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $c->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('Who takes it') }}</span><select name="teacher_id"><option value="">{{ __('The subject\'s teacher') }}</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $c->teacher_id) === $t->id)>{{ $t->name }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('When') }}</span><select name="every" data-kind><option value="week" @selected($every === 'week')>{{ __('Every week') }}</option><option value="once" @selected($every === 'once')>{{ __('One day only (an extra class)') }}</option></select></label>
            <label class="fld" data-for="week"><span>{{ __('Weekday') }}</span><select name="weekday">@foreach (App\Models\Learn\ClassTime::WEEK as $d)<option value="{{ $d }}" @selected((int) old('weekday', $c->weekday) === $d)>{{ Learn::day($d) }}</option>@endforeach</select></label>
            <label class="fld" data-for="once"><span>{{ __('Day') }}</span><input type="date" name="on_day" value="{{ old('on_day', $c->on_day?->toDateString()) }}"></label>
            <div class="two-of"><label class="fld"><span>{{ __('Begins') }}</span><input type="time" name="starts_at" value="{{ old('starts_at', $c->starts_at) }}" required></label><label class="fld"><span>{{ __('Ends') }}</span><input type="time" name="ends_at" value="{{ old('ends_at', $c->ends_at) }}" required></label></div>
            <label class="fld"><span>{{ __('Room') }}</span><input name="room" value="{{ old('room', $c->room) }}" maxlength="100"></label>
            <label class="fld"><span>{{ __('Link, for an online class') }}</span><input name="link" value="{{ old('link', $c->link) }}" placeholder="https://meet.google.com/…" maxlength="500"></label>
        </fieldset>
        <div class="save"><button class="btn">{{ __('Save') }}</button></div>
    </form>
    @if ($c->exists)<form method="post" action="{{ route('staff.lms.class.delete', $c) }}" data-ask="{{ __('Delete the class from the routine for good?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete from the routine') }}</button></form>@endif
@endsection
