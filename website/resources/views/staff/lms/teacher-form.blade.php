<label class="fld"><span>{{ __('Name') }}</span><input name="name" value="{{ $t->name ?? '' }}" required maxlength="200"></label>
<label class="fld"><span>{{ __('Name (English)') }}</span><input name="name_en" value="{{ $t->name_en ?? '' }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Mobile number') }}</span><input name="phone" value="{{ $t->phone ?? '' }}" inputmode="tel" required maxlength="20"></label>
<input type="hidden" name="joins" value="1">
<label class="fld"><span>{{ __('Email of their staff sign-in') }}</span><input type="email" name="staff_email" value="{{ $t->staff_email ?? '' }}" maxlength="200" autocomplete="off"><small>{{ __('Only if this teacher is staff too. Whoever signs in with this email opens this teacher\'s part without another password, so be sure it is theirs. Empty: not joined.') }}</small></label>
<label class="check"><input type="checkbox" name="with_attendance" value="1" @checked($t->with_attendance ?? false)> {{ __('Staff attendance with the same mobile number opens it too') }}</label>
<input type="hidden" name="teaches" value="1">
<div class="fld picks"><span>{{ __('Subjects') }}</span>@forelse ($subjects as $s)<label class="check"><input type="checkbox" name="subjects[]" value="{{ $s->id }}" @checked(isset($t) && $t->subjects->contains($s))> {{ $s->t('name') }}</label>@empty<small>{{ __('No subjects yet. Begin with the first one.') }}</small>@endforelse</div>
