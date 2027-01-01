{{-- Classes that were held at another time than the routine says. --}}
@extends('staff.layout')
@section('title', __('LMS: moved classes'))
@php use App\Models\Learn\{ClassMove, ClassTime, Post}; use App\Support\{Local, Register}; $to = fn ($m) => route('staff.lms.moves', ['month' => $m->format('Y-m')]); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Moved classes') }}</h1><p>{{ __('The routine stays as it is; only that one class has another time.') }}</p></div><a class="btn line" href="{{ route('staff.lms.routine') }}">{{ __('Routine') }}</a></div>
    <div class="tools"><nav class="hop" aria-label="{{ __('When') }}"><a class="ib" href="{{ $to($month->subMonth()) }}" aria-label="{{ __('Previous month') }}"><x-icon name="back"/></a><a href="{{ $to($month) }}" aria-current="true">{{ Register::month($month) }}</a><a class="ib fwd" href="{{ $to($month->addMonth()) }}" aria-label="{{ __('Next month') }}"><x-icon name="back"/></a></nav></div>
    <section class="box lms">
        @if ($moves->isEmpty())<p>{{ __('No class is moved.') }}</p>@else<div class="over"><table class="tbl">
            <thead><tr><th>{{ __('Class') }}</th><th>{{ __('In the routine') }}</th><th>{{ __('Now') }}</th><th>{{ __('Why') }}</th><th></th></tr></thead>
            <tbody>@foreach ($moves as $m)<tr><td><b>{{ $m->lesson->subject->t('name') }}</b><small>{{ collect([$m->by, $m->lesson->batch?->label()])->filter()->join(', ') }}</small></td><td data-l="{{ __('In the routine') }}">{{ ClassMove::dayName($m->day) }}, {{ ClassTime::time($m->lesson->starts_at) }}</td><td data-l="{{ __('Now') }}">@if ($m->to_day)<b>{{ ClassMove::dayName($m->to_day) }}, {{ ClassTime::time($m->starts_at) }}</b>@else<span class="tag y">{{ __('Day not decided yet') }}</span>@endif</td><td data-l="{{ __('Why') }}"><span>{{ $m->why ?? __('No reason given') }}<small>{{ __('Moved by :name, :at', ['name' => $m->who, 'at' => Post::at($m->updated_at)]) }}</small></span></td>
                <td>@if ($m->open)<form method="post" action="{{ route('staff.lms.moves.back', $m) }}" data-ask="{{ __('Hold it at its usual time after all? The trainees are told.') }}">@csrf @method('DELETE')<button class="btn line small">{{ __('Put it back') }}</button></form>@endif</td></tr>@endforeach</tbody>
        </table></div>@endif
    </section>
    @if ($counts->isNotEmpty())<section class="box lms"><h2>{{ __('This month by teacher') }}</h2><ul class="rows">@foreach ($counts as $x)<li><span><b>{{ $x->teacher->t('name') }}</b><small>{{ trans_choice(':n class in the routine|:n classes in the routine', $x->classes, ['n' => Local::digits($x->classes)]) }}</small></span><em @class(['tag', 'y' => $x->moved])>{{ __(':n moved', ['n' => Local::digits($x->moved)]) }}</em></li>@endforeach</ul></section>@endif
@endsection
