{{-- The holidays of the year, and a form for more. --}}
<header><div><h2>{{ __('Holidays') }}</h2><small>{{ __('No weekly class is held on these days. An extra class of one day still is.') }}</small></div></header>
<div class="in apart">
    <h3>{{ __('Ahead') }}</h3>
    @if ($ahead->isEmpty())<p class="muted">{{ __('No holidays are written down yet.') }}</p>@endif
    <ul class="rows hols">@foreach ($ahead as $h)<li><span><b>{{ $h->t('name') }}</b><small>{{ $h->days() }}</small></span><form method="post" action="{{ route('staff.lms.holiday.delete', $h) }}" data-ask="{{ __(':name: hold the classes after all?', ['name' => $h->t('name')]) }}">@csrf @method('DELETE')<button class="btn line small">{{ __('Take out') }}</button></form></li>@endforeach</ul>
    @if ($past->isNotEmpty())<details class="more"><summary>{{ __('Past holidays') }}</summary><ul class="rows hols">@foreach ($past as $h)<li><span><b>{{ $h->t('name') }}</b><small>{{ $h->days() }}</small></span></li>@endforeach</ul></details>@endif
</div>
<form method="post" action="{{ route('staff.lms.holiday') }}" data-send>@csrf
    <div class="in apart">
        <h3>{{ __('One more') }}</h3>
        <div class="two-of"><label class="fld"><span>{{ __('Day') }}</span><input type="date" name="from_day" value="{{ old('from_day', $day->toDateString()) }}" required></label><label class="fld"><span>{{ __('Until (if more than one day)') }}</span><input type="date" name="to_day" value="{{ old('to_day') }}"></label></div>
        <label class="fld"><span>{{ __('Name') }}</span><input name="name" value="{{ old('name') }}" maxlength="150" placeholder="{{ __('For example: Victory Day') }}"></label>
        <label class="fld"><span>{{ __('Name (English)') }}</span><input name="name_en" value="{{ old('name_en') }}" maxlength="150"></label>
        <p class="muted">{{ __('Trainees and teachers are told when it is within a week. They see the others on their routine page.') }}</p>
        <button class="btn">{{ __('Add the holiday') }}</button>
    </div>
</form>
<form method="post" action="{{ route('staff.lms.holiday') }}" data-send>@csrf
    <div class="in">
        <h3>{{ __('The whole year at once') }}</h3>
        <label class="fld"><span>{{ __('A holiday on each line: the date, the last date if there is one, and the name') }}</span><textarea name="many" rows="7" required placeholder="21/2/2027 {{ __('Language Martyrs\' Day') }}&#10;10/3/2027 - 15/3/2027 {{ __('Eid holiday') }}">{{ old('many') }}</textarea></label>
        <button class="btn">{{ __('Add them all') }}</button>
    </div>
</form>
