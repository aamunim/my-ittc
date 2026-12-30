{{-- Trainees and batches that MY ITTC no longer has. --}}
@extends('staff.layout')
@section('title', __('LMS: not in MY ITTC'))
@php use App\Support\Local; $n = fn ($x) => Local::digits($x); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Not in MY ITTC any more') }}</h1><p>{{ __('These trainees and batches are in the LMS, but MY ITTC does not have them.') }}</p></div></div>
    @if ($students->isEmpty() && $batches->isEmpty())<p class="box">{{ __('Everyone in the LMS is in MY ITTC too: there is nothing to delete.') }}</p>@else
        @if (! $left)<p class="note" role="alert">{{ __('MY ITTC has no trainee at all now, so everyone is on this list. Go on only if that is right.') }}</p>@endif
        <p>{{ __('With them go their papers, quizzes, marks, attendance and questions, and the routine, assignments, quizzes and class recordings of these batches. Subjects, lessons, materials and teachers stay.') }} @if ($batches->isNotEmpty()){{ __('A subject that was only for these batches is then for every batch, until you choose others for it.') }}@endif</p>
        @if ($batches->isNotEmpty())<h2 style="margin-top:24px">{{ __('Batches') }} ({{ $n($batches->count()) }})</h2><ul>@foreach ($batches as $b)<li>{{ $b->label() }}</li>@endforeach</ul>@endif
        @if ($students->isNotEmpty())<h2 style="margin-top:24px">{{ __('Trainees') }} ({{ $n($students->count()) }})</h2><div class="box over"><table class="tbl"><thead><tr><th>{{ __('Roll') }}</th><th>{{ __('Name') }}</th><th>{{ __('Batch') }}</th></tr></thead>
            <tbody>@foreach ($students as $s)<tr><td>{{ $n($s->code) }}</td><td>{{ $s->name }}</td><td>{{ $s->batch?->label() ?? '–' }}</td></tr>@endforeach</tbody></table></div>@endif
        <form style="margin-top:20px" method="post" action="{{ route('staff.lms.students.gone') }}" data-confirm="{{ __('Delete them with all their work? They stay in the trash for 30 days.') }}">@csrf @method('DELETE')<input type="hidden" name="students" value="{{ $students->count() }}"><input type="hidden" name="batches" value="{{ $batches->count() }}"><button class="btn">{{ __('Delete these :n trainees and :b batches', ['n' => $n($students->count()), 'b' => $n($batches->count())]) }}</button></form>
    @endif
@endsection
