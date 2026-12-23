{{-- A question with its answers. --}}
@php use App\Support\{Local, Roster}; $by = $question->subject->taughtBy(); @endphp
<div class="cap"><div class="grow"><small class="subj {{ $question->subject->colour() }}"><i></i>{{ $question->subject->t('name') }}</small><h2>{{ $question->lesson?->t('title') ?? __('About the subject') }}</h2></div>
    @if ($question->is_pinned)<em class="tag b">{{ __('Pinned') }}</em>@endif @if ($question->answers->isEmpty())<em class="tag y">{{ __('Waiting') }}</em>@else<em class="tag g">{{ __('Answered') }}</em>@endif
    <form method="post" action="{{ route('staff.lms.question.delete', $question) }}" data-ask="{{ __('Delete the question and its answers?') }}">@csrf @method('DELETE')<button class="ib danger" aria-label="{{ __('Delete the question') }}" title="{{ __('Delete the question') }}"><x-icon name="bin"/></button></form></div>
<article class="word">@include('staff.lms.face', ['name' => $question->student->name, 'id' => $question->student_id])<div><b><a href="{{ route('staff.lms.student', $question->student) }}" data-pane>{{ $question->by() }}</a></b> <small>{{ Local::date($question->created_at) }}</small><p>{{ $question->body }}</p>@if ($question->others_count)<small>{{ trans_choice(':n other asks the same|:n others ask the same', $question->others_count, ['n' => Local::digits($question->others_count)]) }}</small>@endif</div></article>
@foreach ($question->answers as $a)
    <article class="word {{ $a->teacher_id ? 'theirs' : '' }}">@include('staff.lms.face', ['name' => $a->student->name ?? $a->teacher?->t('name') ?? '?', 'id' => $a->student_id ?? $a->teacher_id ?? 0])<div><b>{{ $a->by() }}</b> <small>{{ Local::date($a->created_at) }}</small>@if ($a->is_best) <em class="tag g">{{ __('Best answer') }}</em>@endif
        @if ($a->body)<p>{{ $a->body }}</p>@endif @if ($a->voice)<audio controls preload="none" src="{{ route('staff.lms.file', $a->voice) }}"></audio>@endif
        <form method="post" action="{{ route('staff.lms.answer.delete', $a) }}" data-ask="{{ __('Delete the answer?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete') }}</button></form></div></article>
@endforeach
@if ($question->answers->isEmpty())<p class="muted">{{ $by ? __('No answer yet. :name sees it in the LMS.', ['name' => $by]) : __('No answer yet, and this subject has no teacher.') }}</p>@endif
