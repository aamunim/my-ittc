@extends('staff.layout')
@section('title', 'LMS: Practice Teaching')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>Practice Teaching</h1><a class="btn blue" href="{{ route('staff.lms.school') }}"><x-icon name="plus"/>{{ __('Add a school') }}</a></div>
    @if ($schools->isEmpty())<p>{{ __('No schools yet. Add a school, then choose its observing teacher and trainees.') }}</p>@else
        <div class="box over"><table class="tbl"><thead><tr><th>{{ __('School') }}</th><th>{{ __('Observer') }}</th><th class="n">{{ __('Trainees') }}</th><th class="n">{{ __('Observed') }}</th><th></th></tr></thead>
            <tbody>@foreach ($schools as $s)<tr><td><b>{{ $s->t('name') }}</b><small>{{ $s->address }}</small></td><td data-l="{{ __('Observer') }}">{{ $s->teacher?->t('name') ?? __('None') }}</td><td class="n" data-l="{{ __('Trainees') }}">{{ Local::digits($s->students_count) }}</td><td class="n" data-l="{{ __('Observed') }}">{{ Local::digits($observed[$s->id] ?? 0) }}</td><td class="n"><div class="acts"><a class="btn line small" href="{{ route('staff.lms.school', $s) }}">{{ __('Open') }}</a></div></td></tr>@endforeach</tbody></table></div>
        @if ($without)<p>{{ __('Without a school yet: :without.', ['without' => Local::digits($without)]) }}</p>@endif
    @endif
    <section class="box lms"><h2>{{ __('How many classes each one teaches') }}</h2><form class="lmsfind" method="post" action="{{ route('staff.lms.schools.goal') }}">@csrf @method('PUT')<input type="number" name="classes" min="1" max="200" value="{{ App\Models\Learn\Taught::goal() }}" aria-label="{{ __('Number of classes') }}" required><button class="btn">{{ __('Save') }}</button></form></section>
@endsection
