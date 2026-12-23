@extends('staff.layout')
@section('title', __('LMS: assignments'))
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>{{ __('Assignments') }}</h1>@if ($subjects->isNotEmpty())<a class="btn blue" href="{{ route('staff.lms.task') }}"><x-icon name="plus"/>{{ __('New assignment') }}</a>@endif</div>
    <p>{{ __('Teachers can also give assignments in their own subjects.') }}</p>
    <form class="find lmsfind"><select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) request('subject') === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></form>
    @if ($tasks->isEmpty())<p>{{ __('No assignments yet.') }}</p>@else
        <div class="box over"><table class="tbl">
            <thead><tr><th>{{ __('Name') }}</th><th>{{ __('Teachers') }}</th><th>{{ __('Last day') }}</th><th class="n">{{ __('Handed in') }}</th><th class="n">{{ __('To mark') }}</th><th></th></tr></thead>
            <tbody>@foreach ($tasks as $t)<tr>
                <td class="faced">@include('staff.lms.face', ['colourOf' => $t->subject, 'icon' => 'pen'])<b>{{ $t->t('title') }}</b><small>{{ collect([$t->subject->t('name'), $t->batch?->label()])->filter()->join(', ') }}</small>@if (! $t->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif</td>
                <td data-l="{{ __('Teachers') }}">{{ $t->subject->taughtBy() ?: __('None') }}</td><td data-l="{{ __('Last day') }}">{{ Local::date($t->due_on) }}</td>
                <td class="n" data-l="{{ __('Handed in') }}">{{ Local::digits($t->papers_count) }}</td><td class="n" data-l="{{ __('To mark') }}">{{ Local::digits($t->new_count) }}</td>
                <td class="n"><div class="acts"><a class="btn line small" href="{{ route('staff.lms.task', $t) }}">{{ __('Open') }}</a></div></td>
            </tr>@endforeach</tbody>
        </table></div>{{ $tasks->links('parts.pages') }}
    @endif
@endsection
