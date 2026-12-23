@extends('staff.layout')
@section('title', __('LMS: class recordings'))
@php use App\Models\Learn\Recording; use App\Support\Local; @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Class recordings') }}</h1><p>{{ __('The recording of an online class, for those who missed it or want to see it again. Trainees find it under the subject.') }}</p></div><a class="btn" href="{{ route('staff.lms.recording') }}" data-pane><x-icon name="plus"/>{{ __('New recording') }}</a></div>
    @if ($subjects->count() > 1)<nav class="chips" aria-label="{{ __('Subject') }}"><a href="{{ route('staff.lms.recordings') }}" @unless ($of) aria-current="true" @endunless>{{ __('All subjects') }}</a>@foreach ($subjects as $s)<a href="{{ route('staff.lms.recordings', ['subject' => $s->id]) }}" @if ($of === $s->id) aria-current="true" @endif>{{ $s->t('name') }}</a>@endforeach</nav>@endif
    @if ($missing->isNotEmpty())<section class="box lms"><h2>{{ __('Not added yet') }} <small>{{ Local::digits($missing->count()) }}</small></h2><p class="muted">{{ __('Online classes of the last :n days that are over.', ['n' => Local::digits(Recording::WAITS)]) }}</p>
        <ul class="rows">@foreach ($missing as $c)<li><span><b>{{ $c->subject->t('name') }}</b><small>{{ collect([Recording::at($c->on, $c->starts_at), $c->batch?->label(), $c->takenBy()])->filter()->join(', ') }}</small></span><a class="btn line small" href="{{ route('staff.lms.recording', ['class' => $c->id, 'day' => $c->on]) }}" data-pane aria-label="{{ __('Add the recording of :name, :day', ['name' => $c->subject->t('name'), 'day' => Recording::at($c->on, $c->starts_at)]) }}">{{ __('Add') }}</a></li>@endforeach</ul></section>@endif
    <section class="box lms"><h2>{{ __('Added') }}</h2>
        @if ($recordings->isEmpty())<p>{{ __('No recordings yet.') }}</p>@else<div class="over"><table class="tbl">
            <thead><tr><th>{{ __('Class') }}</th><th>{{ __('Subject') }}</th><th>{{ __('Day') }}</th><th class="n">{{ __('Opened by') }}</th></tr></thead>
            <tbody>@foreach ($recordings as $r)<tr><td><a href="{{ route('staff.lms.recording', $r) }}" data-pane><b>{{ $r->title() }}</b></a></td><td data-l="{{ __('Subject') }}">{{ $r->subject->t('name') }}@if ($r->batch)<small>{{ $r->batch->label() }}</small>@endif</td><td data-l="{{ __('Day') }}">{{ $r->when() }}</td><td class="n" data-l="{{ __('Opened by') }}">{{ Local::digits($r->opened) }}</td></tr>@endforeach</tbody>
        </table></div>{{ $recordings->links('parts.pages') }}@endif
    </section>
@endsection
