@extends('staff.layout')
@section('title', __('Marks from Excel'))
@php use App\Support\{Gradebook, Local}; $n = fn ($x) => Local::digits($x); $back = route('staff.lms.grades', ['subject' => $subject->id, 'batch' => $batch->id]); @endphp
@section('content')
    <p class="crumb"><a href="{{ $back }}">{{ __('Marks and results') }}</a></p>
    <div class="title"><div><h1>{{ __('Marks from Excel') }}</h1><p>{{ $subject->t('name') }}, {{ $batch->label() }}. {{ Gradebook::names()[$part] }}, {{ __('of :n', ['n' => $n($most)]) }}</p></div></div>
    <div class="box lms marksin">
        <div class="split3"><span><b>{{ $n($read->changes->count()) }}</b>{{ __('to save') }}</span><span><b>{{ $n($read->same) }}</b>{{ __('already the same') }}</span><span><b>{{ $n($left) }}</b>{{ __('trainees without a new mark') }}</span></div>
        @if ($read->wrong)<div class="bad"><p><b>{{ trans_choice(':n row is left out|:n rows are left out', count($read->wrong), ['n' => $n(count($read->wrong))]) }}</b></p><ul>@foreach (array_slice($read->wrong, 0, 50) as $why)<li>{{ $why }}</li>@endforeach</ul></div>@endif
        @if ($read->changes->isNotEmpty())
            <ul class="rows">@foreach ($read->changes as $row)<li>@include('staff.lms.face', ['name' => $row->student->name, 'id' => $row->student->id])<span><b>{{ $row->student->name }}</b><small>{{ __('Roll :code', ['code' => $n($row->student->code)]) }}</small></span><span class="shift">@if ($row->was !== null)<s>{{ Gradebook::show($row->was) }}</s> → @endif<b>{{ Gradebook::show($row->now) }}</b></span></li>@endforeach</ul>
            <form method="post" action="{{ route('staff.lms.grades.save', [$subject, $batch]) }}" class="row">@csrf @method('PUT')<input type="hidden" name="some" value="1"><input type="hidden" name="marks" value="{{ $read->changes->mapWithKeys(fn ($r) => [$r->student->id => [$part => (string) $r->now]])->toJson(JSON_FORCE_OBJECT) }}"><button class="btn">{{ __('Save these marks') }}</button><a class="btn line" href="{{ $back }}">{{ __('Not now') }}</a></form>
        @else<p>{{ __('The file changes nothing.') }}</p><a class="btn line" href="{{ $back }}">{{ __('Back') }}</a>@endif
    </div>
@endsection
