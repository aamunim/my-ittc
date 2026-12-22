{{-- Many questions pasted at once: for teachers, and for staff. --}}
<label class="fld"><span>{{ __('The questions') }}</span><textarea name="many" rows="14" required placeholder="১। পিয়াজেঁর তত্ত্বে স্তর কয়টি?&#10;ক) তিনটি&#10;*খ) চারটি&#10;গ) পাঁচটি&#10;ব্যাখ্যা: সংবেদন-সঞ্চালন থেকে আনুষ্ঠানিক সক্রিয়তা।&#10;&#10;২। ...">{{ old('many') }}</textarea>
    <small>{{ __('An empty line between two questions, each answer on its own line, and a star (*) before the right one. A line that begins with "ব্যাখ্যা:" or "Why:" says why.') }}</small></label>
@include('learn.parts.bank-place')
