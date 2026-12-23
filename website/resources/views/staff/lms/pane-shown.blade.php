{{-- All lessons of a subject with a tick for those the trainees see. --}}
<header>@include('staff.lms.face', ['colourOf' => $subject])<div><h2>{{ __('Show or hide many') }}</h2><small>{{ __('Trainees see the ticked lessons.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.subject.shown', $subject) }}" data-send>@csrf
    <div class="in shown">
        @foreach ($chapters as $c)<fieldset><legend><label class="check"><input type="checkbox" data-whole @checked($c->lessons->every->is_published)><b>{{ $c->t('title') }}</b></label></legend>
            @foreach ($c->lessons as $l)<label class="check"><input type="checkbox" name="on[]" value="{{ $l->id }}" @checked($l->is_published)><span>{{ $l->t('title') }}<small>{{ collect([$l->about(), $l->opens_on?->isFuture() ? __('Opens on :day', ['day' => App\Support\Local::date($l->opens_on)]) : null, $l->isWhole() ? null : __('Not complete yet')])->filter()->join(', ') }}</small></span></label>@if ($l->is_published)<input type="hidden" name="was[]" value="{{ $l->id }}">@endif @endforeach</fieldset>@endforeach
    </div>
    <footer><button class="btn">{{ __('Save') }}</button></footer>
</form>
