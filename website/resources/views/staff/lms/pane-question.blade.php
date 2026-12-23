{{-- A question of the bank beside the page, or new ones: one at a time, or many pasted. --}}
@php use App\Support\{Local, Work}; $save = route('staff.lms.bank.question', array_filter([$subject->id, $question->id])); [$word, $colour] = Work::level($right); @endphp
<header><div><small class="subj {{ $subject->colour() }}"><i></i>{{ $subject->t('name') }}</small><h2>{{ $question->exists ? __('Change the question') : __('Add questions') }}</h2></div></header>
@if ($question->exists)
    <form id="drop" method="post" action="{{ route('staff.lms.bank.delete', [$subject, $question]) }}" data-ask="{{ __('Delete the question?') }}">@csrf @method('DELETE')</form>
    @if ($odd)<form id="fine" method="post" action="{{ route('staff.lms.bank.fine', $question) }}" data-send="stay">@csrf</form>@endif
    <form method="post" action="{{ $save }}" data-send="stay">@csrf
        <div class="in"><p><em class="tag {{ $colour }}">{{ $word }}</em> <span class="muted">{{ collect([$right ? trans_choice('asked once, :right% right|asked :n times, :right% right', $right['asked'], ['n' => Local::digits($right['asked']), 'right' => Local::digits($right['percent'])]) : null, $question->quizzes_count ? trans_choice('in :quizzescount quiz|in :quizzescount quizzes', $question->quizzes_count, ['quizzescount' => Local::digits($question->quizzes_count)]) : null])->filter()->join(', ') }}</span></p>@if ($odd)<div class="note odd"><p><b>{{ __('Look again') }}:</b> {{ $odd }}</p><button class="btn line small" type="submit" form="fine">{{ __('It is right as it is') }}</button></div>@endif @include('learn.parts.bank-form')</div>
        <footer><button class="btn">{{ __('Save') }}</button><button class="link" type="submit" form="drop">{{ __('Delete the question') }}</button></footer></form>
@else
    <div class="in" data-tabs>
        <div class="ptabs" role="tablist"><button type="button" role="tab" data-tab="one" aria-selected="true">{{ __('One at a time') }}</button><button type="button" role="tab" data-tab="many" aria-selected="false">{{ __('Many at once') }}</button></div>
        <section data-part="one"><form method="post" action="{{ $save }}" data-send="next" data-next-said="{{ __('Added. You can write the next question.') }}">@csrf<div class="in">@include('learn.parts.bank-form')</div><button class="btn">{{ __('Add') }}</button></form></section>
        <section data-part="many" hidden><form method="post" action="{{ $save }}" data-send="stay">@csrf<div class="in">@include('learn.parts.bank-many')</div><button class="btn">{{ __('Add them all') }}</button></form></section>
    </div>
@endif
