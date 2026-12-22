@extends('learn.layout')
@section('title', __('Observe a class'))
@php use App\Models\Learn\Taught; use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.teaching'), 'label' => __('Observe')])
    <h1>{{ __('Observe a class') }}</h1>
    <p class="sub">{{ collect([$student->name, $one->class, $one->topic, $one->exists ? Local::date($one->day) : null])->filter()->join(', ') }}</p>
    <form method="post" action="{{ route('learn.observe', array_filter([$student->id, $one->id])) }}" data-observe data-back="{{ route('learn.teaching') }}" data-kept="{{ __('No internet. The points are kept on this phone and go by themselves when it is back.') }}">@csrf
        @unless ($one->exists)<div class="form">@include('learn.parts.taught-what')</div>@endunless
        <div class="gr"><div>
            @foreach (Taught::lines() as $i => $line)<fieldset class="obs"><legend>{{ $line }}</legend><div class="pts">@for ($p = 0; $p <= Taught::MOST; $p++)<label><input type="radio" name="points[{{ $i }}]" value="{{ $p }}" required @checked((string) old("points.$i", $one->points[$i] ?? '') === (string) $p)><span>{{ Local::digits($p) }}</span></label>@endfor</div></fieldset>@endforeach
            <label class="fld"><span>{{ __('Comment') }}</span><textarea name="comment" rows="4" maxlength="3000">{{ old('comment', $one->comment) }}</textarea></label>
        </div><aside><p class="mk"><span data-total>{{ Local::digits($one->score ?? 0) }}</span><em> / {{ Local::digits(Taught::most()) }}</em></p><button class="btn blue">{{ __('Give to the trainee') }}</button><small>{{ __('Open this page before you go into a school without internet. The points wait on the phone and go by themselves.') }}</small></aside></div>
    </form>
    @if ($one->exists)<section class="gap"><h2>{{ __('The plan') }}</h2>@php $one = (clone $one)->fill(['observed_at' => null]); @endphp @include('learn.parts.taught')</section>@endif
@endsection
