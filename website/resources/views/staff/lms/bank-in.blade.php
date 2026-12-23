@extends('staff.layout')
@section('title', __('Questions from Excel'))
@php use App\Support\Local; $n = fn ($x) => Local::digits($x); $back = route('staff.lms.bank', ['subject' => $subject->id]); $new = count($read->new); @endphp
@section('content')
    <p class="crumb"><a href="{{ $back }}">{{ __('Question bank') }}</a></p>
    <div class="title"><div><h1>{{ __('Questions from Excel') }}</h1><p>{{ $subject->t('name') }}</p></div></div>
    <div class="box lms marksin">
        <div class="split3"><span><b>{{ $n($new) }}</b>{{ __('to add') }}</span><span><b>{{ $n($read->twice) }}</b>{{ __('there already, left out') }}</span><span><b>{{ $n(count($read->wrong)) }}</b>{{ __('with a mistake, left out') }}</span></div>
        @if ($read->wrong)<div class="bad"><p><b>{{ trans_choice(':n row is left out|:n rows are left out', count($read->wrong), ['n' => $n(count($read->wrong))]) }}</b></p><ul>@foreach (array_slice($read->wrong, 0, 50) as $why)<li>{{ $why }}</li>@endforeach</ul></div>@endif
        @if ($read->lost)<p class="note">{{ __('The subject has no chapter with these names, so their questions get the one you chose, or none: :names', ['names' => implode(', ', $read->lost)]) }}</p>@endif
        @if ($new)
            <ul class="rows">@foreach ($read->new as $q)<li><span><b class="pre">{{ $q['body'] }}</b><small>{{ collect([$q['chapter'], $q['in_practice'] ? __('Practice') : null])->filter()->join(', ') }}</small></span><span class="shift"><b>{{ $q['options'][0] }}</b> <small>{{ implode(', ', array_slice($q['options'], 1)) }}</small></span></li>@endforeach</ul>
            <form method="post" action="{{ route('staff.lms.bank.import', $subject) }}" class="row">@csrf @method('PUT')<input type="hidden" name="questions" value="{{ json_encode(array_map(fn ($q) => Illuminate\Support\Arr::except($q, 'chapter'), $read->new), JSON_UNESCAPED_UNICODE) }}"><button class="btn">{{ trans_choice('Add this question|Add these questions', $new) }}</button><a class="btn line" href="{{ $back }}">{{ __('Not now') }}</a></form>
        @else<p>{{ __('The file has nothing new.') }}</p><a class="btn line" href="{{ $back }}">{{ __('Back') }}</a>@endif
    </div>
@endsection
