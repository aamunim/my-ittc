@extends('learn.layout')
@section('title', __('Move this class'))
@php
    use App\Models\Learn\{ClassMove, ClassTime}; use App\Support\{ClassMoves, Local};
    $none = (bool) old('none', $none); $at = old('at', ClassMoves::clock($at)); $to = old('to', $to->toDateString()); $why = old('why', $why);
    $mv = ['length' => $length, 'day' => $day->toDateString(), 'usual' => $usual, 'busy' => $busy, 'today' => today()->toDateString(), 'now' => now()->hour * 60 + now()->minute, 'over' => __('This time is over. Choose a later one.'), 'same' => __('This is its time in the routine.'), 'free' => __('Take :time, it is free'), 'span' => __(':from to :to'), 'later' => __('No new day yet'), 'go' => __('Move and tell them'), 'anyway' => __('Move it anyway')];
@endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.routine', ['from' => $day->toDateString()]), 'label' => __('Class routine')])
    <h1>{{ __('Move this class') }}</h1>
    <p class="sub"><b>{{ $class->subject->t('name') }}</b><br>{{ $about }}</p>
    @if ($move)<div class="say"><p><b>{{ $move->words() }}</b></p><form method="post" action="{{ route('learn.move', [$class->id, $day->toDateString()]) }}">@csrf @method('DELETE')<button class="btn line sm">{{ __('Put it back') }}</button></form></div>@endif
    <form class="form mv" method="post" action="{{ route('learn.move', [$class->id, $day->toDateString()]) }}" data-mv="{{ json_encode($mv, JSON_UNESCAPED_UNICODE) }}">@csrf
        <div class="quick">
            @foreach ($quick as [$name, $on, $minutes])<button type="button" data-to="{{ $on->toDateString() }}" data-at="{{ ClassMoves::clock($minutes) }}"><b>{{ $name }}</b><span>{{ ClassMove::dayName($on) }}, {{ ClassTime::time(ClassMoves::clock($minutes)) }}</span></button>@endforeach
            <label><input type="checkbox" name="none" value="1" @checked($none)><b>{{ __('Not decided yet') }}</b><span>{{ __('Told later') }}</span></label>
        </div>
        <fieldset class="strip-of"><legend>{{ __('Or choose it yourself') }}</legend>
            <div>@foreach ($days as $d)<label><input type="radio" name="to" value="{{ $d->day->toDateString() }}" data-words="{{ ClassMove::dayName($d->day) }}" @checked($to === $d->day->toDateString()) @disabled($d->taken)><span>{{ Local::weekday($d->day) }}<b>{{ Local::digits($d->day->day) }}</b><small>{{ $d->note ?? ($d->taken ? __('has one') : '') }}</small></span></label>@endforeach</div>
        </fieldset>
        <label class="fld"><span>{{ __('Starts at') }}</span><input type="time" name="at" value="{{ $at }}"></label>
        <label class="fld"><span>{{ __('Why? You may leave it out') }}</span><input name="why" value="{{ $why }}" maxlength="200" list="whys"><datalist id="whys">@foreach (ClassMoves::WHY as $w)<option value="{{ __($w) }}">@endforeach</datalist></label>
        <p>{{ __('The link stays the same. Only this one class is moved, the routine is not changed.') }}</p>
        <div class="say warn-say" data-clash @unless ($errors->has('sure')) hidden @endunless><p>{{ $errors->first('sure') }}</p><button class="btn line sm" type="button" hidden></button><label class="of-sure"><input type="checkbox" name="sure" value="1"> <span>{{ __('Move it anyway') }}</span></label></div>
        <div class="steps stay"><p><b data-new></b><small>{{ trans_choice(':n trainee is told at once.|:n trainees are told at once.', $told, ['n' => Local::digits($told)]) }}</small></p><button class="btn blue">{{ __('Move and tell them') }}</button></div>
    </form>
@endsection
