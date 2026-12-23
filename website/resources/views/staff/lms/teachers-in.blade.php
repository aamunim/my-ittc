@extends('staff.layout')
@section('title', __('Teachers from Excel'))
@php use App\Support\Local; $n = fn ($x) => Local::digits($x); $back = route('staff.lms.teachers'); $new = count($read->new); @endphp
@section('content')
    <p class="crumb"><a href="{{ $back }}">{{ __('Teachers') }}</a></p>
    <div class="title"><div><h1>{{ __('Teachers from Excel') }}</h1></div></div>
    <div class="box lms marksin">
        <div class="split3"><span><b>{{ $n($new) }}</b>{{ __('to add') }}</span><span><b>{{ $n($read->twice) }}</b>{{ __('there already, left out') }}</span><span><b>{{ $n(count($read->wrong)) }}</b>{{ __('with a mistake, left out') }}</span></div>
        @if ($read->wrong)<div class="bad"><p><b>{{ trans_choice(':n row is left out|:n rows are left out', count($read->wrong), ['n' => $n(count($read->wrong))]) }}</b></p><ul>@foreach (array_slice($read->wrong, 0, 50) as $why)<li>{{ $why }}</li>@endforeach</ul></div>@endif
        @if ($read->lost)<p class="note">{{ __('There are no subjects with these names, so they are left out: :names', ['names' => implode(', ', $read->lost)]) }}</p>@endif
        @if ($new)
            <ul class="rows">@foreach ($read->new as $t)<li><span><b>{{ $t['name'] }}</b><small>{{ collect([$t['name_en'], $n($t['phone'])])->filter()->join(', ') }}</small></span><span class="shift"><small>{{ implode(', ', $t['teaches']) ?: __('No subject yet') }}</small></span></li>@endforeach</ul>
            <form method="post" action="{{ route('staff.lms.teachers.import') }}" class="row">@csrf @method('PUT')<input type="hidden" name="teachers" value="{{ json_encode(array_map(fn ($t) => Illuminate\Support\Arr::except($t, 'teaches'), $read->new), JSON_UNESCAPED_UNICODE) }}"><button class="btn">{{ trans_choice('Add this teacher|Add these teachers', $new) }}</button><a class="btn line" href="{{ $back }}">{{ __('Not now') }}</a></form>
        @else<p>{{ __('The file has nothing new.') }}</p><a class="btn line" href="{{ $back }}">{{ __('Back') }}</a>@endif
    </div>
@endsection
