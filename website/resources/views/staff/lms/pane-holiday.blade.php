<header><div><h2>{{ __('Holiday') }}</h2><small>{{ __('All classes of that day are cancelled together.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.holiday') }}" data-send>@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Date') }}</span><input type="date" name="day" value="{{ old('day', $day->toDateString()) }}" required></label>
        <label class="fld"><span>{{ __('Reason') }}</span><input name="why" value="{{ old('why') }}" maxlength="200" placeholder="{{ __('For example: Victory Day') }}"></label>
        <p class="muted">{{ __('Trainees and teachers of these classes are told at once.') }}</p>
    </div>
    <footer><button class="btn">{{ __('Cancel all classes') }}</button></footer>
</form>
